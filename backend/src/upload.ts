/**
 * Photo upload: one JPEG per request, base64 in the JSON body.
 *
 * Exactly-once: the client sends the same item ID on every retry. The Log is
 * the record of finished items; an "in flight" marker in the cache covers the
 * gap while a first attempt is still writing (its retry gets `server` and
 * tries again later, by which time it is a `duplicate`). The file write itself
 * runs outside the lock so one slow upload doesn't hold up the ward.
 */
import { TAB_LOG } from './config';
import { submitterName, noteUpload, withLock, Reply } from './auth';
import { appendNotes, getOrCreateActivityFolder, nextSeq } from './drive';
import { base64Size, itemFileName, looksLikeJpeg, parseActivityTypes, sheetSafe, validateUploadFields } from './pure';
import { logHasItem, settingNumber, settings, tab } from './sheet';

const INFLIGHT_SECONDS = 180;

export function uploadPhoto(d: Record<string, unknown>): Reply {
  const f = validateUploadFields(d, parseActivityTypes(settings().activityTypes));
  if (!f) return { ok: false, err: 'invalid' };
  if (typeof d.photo !== 'string' || !d.photo) return { ok: false, err: 'invalid' };

  const maxBytes = settingNumber('maxPhotoMB', 8) * 1024 * 1024;
  if (base64Size(d.photo) > maxBytes) return { ok: false, err: 'too_large' };
  let bytes: GoogleAppsScript.Byte[];
  try {
    bytes = Utilities.base64Decode(d.photo);
  } catch (e) {
    return { ok: false, err: 'invalid' };
  }
  if (!looksLikeJpeg(bytes)) return { ok: false, err: 'invalid' };

  const cache = CacheService.getScriptCache();
  const inflightKey = 'inflight:' + f.id;

  // Step 1 (locked): duplicate check, claim the ID, folder and number.
  const claim = withLock(() => {
    if (logHasItem(f.id)) return { dup: true as const };
    if (cache.get(inflightKey)) return { busy: true as const };
    cache.put(inflightKey, '1', INFLIGHT_SECONDS);
    const folder = getOrCreateActivityFolder(f.date, f.activity);
    return { folder, seq: nextSeq(folder) };
  });
  if ('dup' in claim) return { ok: false, err: 'duplicate' };
  if ('busy' in claim) return { ok: false, err: 'server' };

  try {
    const submitter = submitterName(f.token);
    const name = itemFileName(f.date, f.activity, claim.seq, 'jpg');

    // Step 2 (unlocked): the slow part.
    const file = claim.folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    const desc = [`${f.activity} - ${f.date}`, f.notes, submitter ? `Submitted by ${submitter}` : '']
      .filter(Boolean)
      .join('\n');
    file.setDescription(desc.slice(0, 4000));

    // Step 3 (locked): the Log row makes it "done"; notes.md alongside.
    withLock(() => {
      tab(TAB_LOG).appendRow([
        new Date(),
        f.id,
        f.date,
        sheetSafe(f.activity),
        sheetSafe(f.notes),
        sheetSafe(submitter),
        f.token,
        'photo',
        file.getUrl(),
        f.consent,
      ]);
      if (f.notes) appendNotes(claim.folder, `- **${name}** (${submitter || 'unknown'}): ${f.notes}\n`);
    });
    noteUpload(f.token);
    return { ok: true };
  } catch (e) {
    console.error('upload failed', f.id, e);
    return { ok: false, err: 'server' };
  } finally {
    cache.remove(inflightKey);
  }
}
