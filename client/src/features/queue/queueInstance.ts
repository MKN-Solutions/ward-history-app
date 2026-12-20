// The app's single upload queue: IndexedDB storage and the ward
// scripts. Works through the queue on start, when the connection comes back, when the app returns to the
// front, and every 15 seconds.
import { computed } from 'vue';
import { UploadQueue } from './uploadQueue';
import { DexieQueueRepository } from './repository';
import type { Result } from '../../api/client';
import { uploadPhoto, videoChunk, videoStart } from '../../api/ward';
import { beginBusy } from '../../shared/activity';
import { updateWard, wardById } from '../../ward/wards';
import type { QueueItem } from './types';

/** base64 of a Blob, without the data: prefix. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error ?? new Error('Could not read the photo'));
    r.readAsDataURL(blob);
  });
}

/** Video chunk size: a multiple of 256 KB, as Drive's resumable upload requires (backend VIDEO_CHUNK_BYTES). */
export const VIDEO_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * A video goes in chunks. videoStart says where to begin (0, or further if an earlier try got part of the way),
 * then each chunk's answer says where to carry on. Any trouble ends this try; the next one picks up where the
 * ward got to.
 */
async function sendVideo(item: QueueItem, video: Blob, token: string): Promise<Result<unknown>> {
  const fields = { id: item.id, token, activity: item.activity, date: item.date, notes: item.notes, consent: item.consent };
  const started = await videoStart(item.ward, { ...fields, mime: item.mime || video.type || 'video/mp4', size: video.size, seconds: item.seconds || 0 });
  if (started.kind !== 'ok') return started;
  let next = started.data.next ?? 0;
  if (started.data.done) return started;
  for (let guard = 0; guard < 1000; guard++) {
    item.sent = next;
    const data = await blobToBase64(video.slice(next, Math.min(next + VIDEO_CHUNK_BYTES, video.size)));
    const r = await videoChunk(item.ward, { id: item.id, token, offset: next, data });
    if (r.kind !== 'ok') return r;
    if (r.data.done) {
      item.sent = video.size;
      return r;
    }
    next = r.data.next ?? next;
  }
  return { kind: 'network', reason: 'timeout' };
}

async function send(item: QueueItem, media: Blob): Promise<Result<unknown>> {
  const ward = wardById(item.ward);
  if (!ward) return { kind: 'err' as const, code: 'auth' as const };
  if (item.kind === 'video') return sendVideo(item, media, ward.token);
  const photo = media;
  return uploadPhoto(item.ward, {
    id: item.id,
    token: ward.token,
    activity: item.activity,
    date: item.date,
    notes: item.notes,
    consent: item.consent,
    photo: await blobToBase64(photo),
  });
}

let queue: UploadQueue | null = null;

export function useQueue(): UploadQueue {
  if (queue) return queue;
  const instance = new UploadQueue({
    repository: new DexieQueueRepository(),
    send,
    online: () => navigator.onLine,
    beginBusy,
    onAccess: (wardId, code) => {
      // The ward no longer knows or allows this phone: show the waiting screen, which checks again.
      updateWard(wardId, { registration: code === 'blocked' ? 'blocked' : code === 'auth' ? 'new' : 'pending' });
    },
  });
  queue = instance;

  void instance.load().then(() => instance.retryNow());
  window.addEventListener('online', () => void instance.retryNow());
  window.setInterval(() => void instance.tick(), 15_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void instance.retryNow();
  });
  return instance;
}

/** Counts for the summary line ("3 uploading, 12 done") for one ward. */
export function useCounts(ward: () => string) {
  const q = useQueue();
  return computed(() => {
    const mine = q.state.items.filter((i) => i.ward === ward());
    return {
      waiting: mine.filter((i) => i.state !== 'done' && i.state !== 'rejected').length,
      rejected: mine.filter((i) => i.state === 'rejected').length,
      done: mine.filter((i) => i.state === 'done').length,
    };
  });
}
