// Picked or taken photos -> shrunk JPEG + thumbnail -> the upload queue. One photo at a time, so a phone with
// little memory never holds several full-size pictures at once.
import { beginBusy } from '../../shared/activity';
import { PHOTO_MAX_SIDE, photoThumb, shrinkPhoto } from '../../shared/capture/shrinkPhoto';
import { diag } from '../../shared/diagnostics';
import { protectStorage, storage } from '../../shared/device/storage';
import type { UploadQueue } from '../queue/uploadQueue';
import type { CapturePrefs } from './capturePrefs';

export interface AddResult {
  added: number;
  failed: number;
  /** The new queue items, for the screen's "this submission" list */
  ids: string[];
}

export async function addPhotos(
  queue: UploadQueue,
  ward: string,
  files: File[],
  prefs: CapturePrefs,
  notes: string,
  onProgress?: (done: number, total: number) => void,
): Promise<AddResult> {
  const endBusy = beginBusy();
  if (!storage.persisted) void protectStorage();
  let added = 0;
  let failed = 0;
  const ids: string[] = [];
  try {
    for (const [i, file] of files.entries()) {
      onProgress?.(i, files.length);
      try {
        const photo = await shrinkPhoto(file, PHOTO_MAX_SIDE);
        const thumb = await photoThumb(file);
        const item = await queue.add(
          {
            id: crypto.randomUUID(),
            ward,
            kind: 'photo',
            mime: 'image/jpeg',
            activity: prefs.activity,
            date: prefs.date,
            notes: notes.trim(),
            consent: prefs.consent,
            thumb,
            size: photo.size,
          },
          photo,
        );
        ids.push(item.id);
        added++;
      } catch (e) {
        failed++;
        diag(`photo not added (${file.type || 'unknown type'}): ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    onProgress?.(files.length, files.length);
    return { added, failed, ids };
  } finally {
    endBusy();
  }
}
