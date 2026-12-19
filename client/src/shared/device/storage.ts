// Device storage: keep unsent media safe from the browser's clean-up, and show how full it is.
import { reactive } from 'vue';

export const storage = reactive({ usedMB: 0, freeMB: 0, persisted: false, known: false });

/** Ask the browser not to clear our data under storage pressure. Call on first capture. */
export async function protectStorage(): Promise<boolean> {
  try {
    storage.persisted = (await navigator.storage?.persist?.()) ?? false;
  } catch {
    storage.persisted = false;
  }
  return storage.persisted;
}

export async function refreshStorage(): Promise<void> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate) {
      storage.usedMB = Math.round((estimate.usage ?? 0) / 1_048_576);
      storage.freeMB = Math.max(0, Math.round(((estimate.quota ?? 0) - (estimate.usage ?? 0)) / 1_048_576));
      storage.known = true;
    }
    storage.persisted = (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    /* not available in this browser */
  }
}

/** Warn below this much free space. */
export const LOW_STORAGE_MB = 200;
