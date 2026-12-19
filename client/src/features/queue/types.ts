// A photo stored on the device until the ward has it.
import type { Consent } from '../../api/contracts';
import type { ItemState } from './queueState';

export interface QueueItem {
  /** Device-made UUID: the idempotency key. Every retry sends the same one. */
  id: string;
  /** Ward (deployment ID) it goes to. */
  ward: string;

  activity: string;
  /** YYYY-MM-DD, the activity's date (not when the photo was taken). */
  date: string;
  notes: string;
  consent: Consent;

  /** 160 px JPEG data URL, kept after upload for the list. */
  thumb: string;
  size: number;
  /** ISO time it was added. */
  capturedAt: string;

  state: ItemState;
  attempts: number;
  /** ms epoch: don't try before this (0 = now). */
  nextAt: number;
  /** Why it's waiting or failed, in words. */
  message: string;
  sentAt: string | null;
}

export type NewItem = Pick<QueueItem, 'id' | 'ward' | 'activity' | 'date' | 'notes' | 'consent' | 'thumb' | 'size'>;
