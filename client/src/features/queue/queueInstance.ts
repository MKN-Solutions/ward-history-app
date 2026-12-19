// The app's single upload queue: IndexedDB storage and the ward
// scripts. Works through the queue on start, when the connection comes back, when the app returns to the
// front, and every 15 seconds.
import { computed } from 'vue';
import { UploadQueue } from './uploadQueue';
import { DexieQueueRepository } from './repository';
import { uploadPhoto } from '../../api/ward';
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

async function send(item: QueueItem, photo: Blob) {
  const ward = wardById(item.ward);
  if (!ward) return { kind: 'err' as const, code: 'auth' as const };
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
