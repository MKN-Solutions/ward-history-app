/**
 * Web app entry: one URL, RPC style. GET ?action=info; everything else is a
 * POST with a text/plain JSON body (no CORS preflight). Always HTTP 200;
 * errors are { ok: false, err }.
 */
import { BACKEND_VERSION } from './config';
import { Reply, guard, guardDevice, register, status } from './auth';
import { logoDataUrl } from './drive';
import { cleanColor, parseActivityTypes, settingYes } from './pure';
import { settings } from './sheet';
import { uploadPhoto } from './upload';
import { videoChunk, videoStart } from './video';
import { onEdit, onOpen, wardAppGetLink, wardAppSetUrl, wardAppSetup, wardAppUpdateHelp } from './menu';

function json(o: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Only non-sensitive ward details. */
function getInfo(): Reply {
  const s = settings();
  return {
    ok: true,
    wardName: s.wardName || '',
    stakeName: s.stakeName || '',
    unitNumber: s.unitNumber || '',
    color: cleanColor(s.color),
    activityTypes: parseActivityTypes(s.activityTypes),
    logo: logoDataUrl(s.logoFileId || ''),
    approveNewPhones: settingYes(s.approveNewPhones, true),
    version: `${s.version || '1'}/${BACKEND_VERSION}`,
  };
}

function safely(fn: () => Reply): Reply {
  try {
    return fn();
  } catch (e) {
    console.error(e);
    return { ok: false, err: 'server', detail: String(e instanceof Error ? e.message : e).slice(0, 200) };
  }
}

export function doGet(e: GoogleAppsScript.Events.DoGet): GoogleAppsScript.Content.TextOutput {
  return json(safely(() => (e && e.parameter && e.parameter.action === 'info' ? getInfo() : { ok: false, err: 'invalid' })));
}

export function doPost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  return json(
    safely(() => {
      let d: Record<string, unknown>;
      try {
        d = JSON.parse(e.postData.contents);
      } catch (err) {
        return { ok: false, err: 'invalid' };
      }
      if (!d || typeof d !== 'object') return { ok: false, err: 'invalid' };
      switch (d.action) {
        case 'register':
          return register(d);
        case 'status':
          return status(d);
        case 'upload':
          return guard(d, uploadPhoto);
        case 'videoStart':
          return guard(d, videoStart);
        case 'videoChunk':
          // not rate-limited per call: one video is many chunks (videoStart counted it)
          return guardDevice(d, videoChunk);
        default:
          return { ok: false, err: 'invalid' };
      }
    }),
  );
}

export { onEdit, onOpen, wardAppSetup, wardAppGetLink, wardAppSetUrl, wardAppUpdateHelp };
