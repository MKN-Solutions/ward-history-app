// A photo or video stored on the device until the ward has it.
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

  /** 'photo' (one request) or 'video' (sent in chunks). Items saved before videos existed have none: photo. */
  kind?: 'photo' | 'video';
  /** The file's type, e.g. image/jpeg or video/mp4. */
  mime?: string;
  /** A video's length in seconds (0 if unknown). */
  seconds?: number;
  /** Bytes of a video the ward already has, for the progress shown while it uploads. */
  sent?: number;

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

export type NewItem = Pick<
  QueueItem,
  'id' | 'ward' | 'activity' | 'date' | 'notes' | 'consent' | 'thumb' | 'size' | 'kind' | 'mime' | 'seconds'
>;
