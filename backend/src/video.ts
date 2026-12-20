/**
 * Video upload, in chunks: a 2-minute video is too big for one Apps Script request (about 50 MB, and base64
 * makes it a third bigger). The script opens a Drive resumable upload session and passes each chunk on:
 *
 *   videoStart { id, token, activity, date, notes, consent, mime, size, seconds } -> { ok, next }
 *   videoChunk { id, token, offset, data (base64) }                                -> { ok, next } | { ok, done }
 *
 * `next` is the byte Drive wants next, so a phone that lost its connection carries on from there instead of
 * starting over. The session lives in the cache for 6 hours; after that (or if Drive forgets it), videoChunk
 * answers `server` and the phone's next try calls videoStart again, which opens a new one.
 *
 * Exactly-once, as for photos: the item ID is the key, and the Log row makes it "done". A videoStart for an
 * item already in the Log answers `duplicate`; one for an item already under way answers where it got to.
 */
import { TAB_LOG } from './config';
import { Reply, noteUpload, submitterName, withLock } from './auth';
import { appendNotes, getOrCreateActivityFolder, nextSeq } from './drive';
import {
  chunkFits,
  itemFileName,
  nextOffsetFromRange,
  parseActivityTypes,
  sheetSafe,
  validateUploadFields,
  videoMeta,
} from './pure';
import { logHasItem, settingNumber, settings, tab } from './sheet';

const SESSION_SECONDS = 6 * 60 * 60; // CacheService's longest
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id';

interface Session {
  url: string;
  folderId: string;
  name: string;
  mime: string;
  size: number;
  token: string;
  date: string;
  activity: string;
  notes: string;
  consent: string;
  submitter: string;
}

const cacheKey = (id: string) => 'vid:' + id;

function loadSession(id: string): Session | null {
  const raw = CacheService.getScriptCache().get(cacheKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch (e) {
    return null;
  }
}

function header(res: GoogleAppsScript.URL_Fetch.HTTPResponse, name: string): string {
  const all = res.getAllHeaders() as Record<string, string | string[]>;
  for (const k of Object.keys(all)) {
    if (k.toLowerCase() === name.toLowerCase()) {
      const v = all[k];
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return '';
}

/** The video is in Drive: the Log row makes it "done", then notes and the member's count. */
function finish(id: string, s: Session, fileId: string): Reply {
  withLock(() => {
    if (!logHasItem(id)) {
      tab(TAB_LOG).appendRow([
        new Date(),
        id,
        s.date,
        sheetSafe(s.activity),
        sheetSafe(s.notes),
        sheetSafe(s.submitter),
        s.token,
        'video',
        `https://drive.google.com/file/d/${fileId}/view`,
        s.consent,
      ]);
      if (s.notes) {
        appendNotes(DriveApp.getFolderById(s.folderId), `- **${s.name}** (${s.submitter || 'unknown'}): ${s.notes}\n`);
      }
    }
  });
  CacheService.getScriptCache().remove(cacheKey(id));
  noteUpload(s.token);
  return { ok: true, done: true };
}

/** Asks Drive how far the upload got. */
function askDrive(id: string, s: Session): Reply {
  const res = UrlFetchApp.fetch(s.url, {
    method: 'put',
    headers: { 'Content-Range': `bytes */${s.size}` },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code === 308) return { ok: true, next: nextOffsetFromRange(header(res, 'Range')) };
  if (code === 200 || code === 201) return finish(id, s, (JSON.parse(res.getContentText()) as { id: string }).id);
  // Drive no longer knows the session: start again with a new one
  CacheService.getScriptCache().remove(cacheKey(id));
  console.warn('video session gone', id, code, res.getContentText().slice(0, 300));
  return { ok: false, err: 'server', detail: `drive status ${code}: ${res.getContentText().slice(0, 150)}` };
}

export function videoStart(d: Record<string, unknown>): Reply {
  const f = validateUploadFields(d, parseActivityTypes(settings().activityTypes));
  if (!f) return { ok: false, err: 'invalid' };
  const meta = videoMeta(d, settingNumber('maxVideoMB', 100) * 1024 * 1024);
  if (meta === 'too_large') return { ok: false, err: 'too_large' };
  if (!meta) return { ok: false, err: 'invalid' };

  const claim = withLock(() => {
    if (logHasItem(f.id)) return { dup: true as const };
    const existing = loadSession(f.id);
    if (existing) return { existing };
    const folder = getOrCreateActivityFolder(f.date, f.activity);
    return { folder, seq: nextSeq(folder) };
  });
  if ('dup' in claim) return { ok: false, err: 'duplicate' };
  if ('existing' in claim) return claim.existing ? askDrive(f.id, claim.existing) : { ok: false, err: 'server' };

  const submitter = submitterName(f.token);
  const name = itemFileName(f.date, f.activity, claim.seq, meta.ext);
  const description = [`${f.activity} - ${f.date}`, f.notes, submitter ? `Submitted by ${submitter}` : '']
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);
  const res = UrlFetchApp.fetch(UPLOAD_URL, {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({ name, parents: [claim.folder.getId()], mimeType: meta.mime, description }),
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': meta.mime,
      'X-Upload-Content-Length': String(meta.size),
    },
    muteHttpExceptions: true,
  });
  const url = header(res, 'Location');
  if (res.getResponseCode() !== 200 || !url) {
    console.error('video session not opened', f.id, res.getResponseCode(), res.getContentText().slice(0, 300));
    return { ok: false, err: 'server', detail: `drive start ${res.getResponseCode()}: ${res.getContentText().slice(0, 150)}` };
  }
  const session: Session = {
    url,
    folderId: claim.folder.getId(),
    name,
    mime: meta.mime,
    size: meta.size,
    token: f.token,
    date: f.date,
    activity: f.activity,
    notes: f.notes,
    consent: f.consent,
    submitter,
  };
  CacheService.getScriptCache().put(cacheKey(f.id), JSON.stringify(session), SESSION_SECONDS);
  return { ok: true, next: 0 };
}

export function videoChunk(d: Record<string, unknown>): Reply {
  const id = String(d.id || '');
  const s = loadSession(id);
  if (!s || s.token !== d.token) {
    if (logHasItem(id)) return { ok: false, err: 'duplicate' };
    return { ok: false, err: 'server' }; // no session (expired): the phone starts again with videoStart
  }
  if (typeof d.data !== 'string' || !d.data) return { ok: false, err: 'invalid' };
  let bytes: GoogleAppsScript.Byte[];
  try {
    bytes = Utilities.base64Decode(d.data);
  } catch (e) {
    return { ok: false, err: 'invalid' };
  }
  const offset = Number(d.offset);
  if (!chunkFits(offset, bytes.length, s.size)) return { ok: false, err: 'invalid' };

  const res = UrlFetchApp.fetch(s.url, {
    method: 'put',
    contentType: s.mime,
    payload: bytes,
    headers: { 'Content-Range': `bytes ${offset}-${offset + bytes.length - 1}/${s.size}` },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code === 308) return { ok: true, next: nextOffsetFromRange(header(res, 'Range')) };
  if (code === 200 || code === 201) return finish(id, s, (JSON.parse(res.getContentText()) as { id: string }).id);
  // Wrong offset (an earlier answer was lost), or Drive hiccuped: ask where it got to
  console.warn('video chunk refused', id, code, res.getContentText().slice(0, 300));
  return askDrive(id, s);
}
