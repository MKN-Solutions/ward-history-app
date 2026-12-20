// Upload stages for one photo. Pure: no I/O, fully tested. An
// Apps Script upload is one request (no register / signed URL / link steps), so there are fewer stages:
//
//   queued -> uploading -> done
//                |
//                +-> retry     (no answer, timeout, Google busy: tried again with backoff)
//                +-> held      (this phone isn't approved yet, or was blocked: tried again later)
//                +-> rejected  (the ward refused the photo itself: the member decides)
import type { ErrCode } from '../../api/contracts';
import type { Result } from '../../api/client';

export type ItemState = 'queued' | 'uploading' | 'retry' | 'held' | 'rejected' | 'done';

export interface StageInfo {
  label: string;
  tone: 'muted' | 'info' | 'ok' | 'warn' | 'bad';
}

export const STAGES: Record<ItemState, StageInfo> = {
  queued: { label: 'Waiting to upload', tone: 'muted' },
  uploading: { label: 'Uploading…', tone: 'info' },
  retry: { label: 'Will try again', tone: 'warn' },
  held: { label: 'Waiting for the clerk', tone: 'warn' },
  rejected: { label: 'Not accepted', tone: 'bad' },
  done: { label: 'Uploaded', tone: 'ok' },
};

/** README "Reliability": 2 s, 5 s, 15 s, 1 min, then every 5 min (and at once on the next app open or `online`). */
export const BACKOFF_MS = [2_000, 5_000, 15_000, 60_000];
export const LONG_WAIT_MS = 5 * 60_000;
/** A device waiting for approval asks again this often (the status screen also checks). */
export const HELD_WAIT_MS = 5 * 60_000;

export function backoff(attempts: number): number {
  return attempts >= 1 && attempts <= BACKOFF_MS.length ? BACKOFF_MS[attempts - 1] : LONG_WAIT_MS;
}

export interface Outcome {
  state: Extract<ItemState, 'done' | 'retry' | 'held' | 'rejected'>;
  /** ms from now before the next try (0 for done/rejected) */
  waitMs: number;
  /** Shown to the member under the item. */
  message: string;
  /** The ward said this device isn't (or is no longer) allowed: the app re-checks its registration. */
  access?: Extract<ErrCode, 'auth' | 'pending' | 'blocked'>;
}

const REJECT_MESSAGE: Partial<Record<ErrCode, string>> = {
  invalid: 'The ward did not accept this (check the activity and date).',
  too_large: 'This is larger than the ward allows (videos can be up to 2 minutes).',
};

/** What an upload's answer means for the item. `attempts` counts this one. */
export function outcome(result: Result<unknown>, attempts: number): Outcome {
  if (result.kind === 'ok') return { state: 'done', waitMs: 0, message: '' };
  if (result.kind === 'network') {
    const message = result.reason === 'offline' ? 'No connection' : result.reason === 'timeout' ? 'Timed out' : 'Google did not answer';
    return { state: 'retry', waitMs: backoff(attempts), message };
  }
  switch (result.code) {
    case 'duplicate':
      // The ward already has it: an earlier try got through but its answer was lost.
      return { state: 'done', waitMs: 0, message: '' };
    case 'pending':
    case 'auth':
      return { state: 'held', waitMs: HELD_WAIT_MS, message: 'Waiting for the clerk to approve this phone', access: result.code };
    case 'blocked':
      return { state: 'held', waitMs: HELD_WAIT_MS, message: 'This phone is blocked by the ward', access: 'blocked' };
    case 'rate_limited':
      return { state: 'retry', waitMs: Math.max(60_000, backoff(attempts)), message: 'Many uploads at once: waiting a minute' };
    case 'invalid':
    case 'too_large':
      return { state: 'rejected', waitMs: 0, message: REJECT_MESSAGE[result.code]! };
    default:
      return { state: 'retry', waitMs: backoff(attempts), message: 'Google was busy' };
  }
}

/** Stages the queue works on by itself, once their wait is over. */
export function isActionable(state: ItemState): boolean {
  return state === 'queued' || state === 'retry' || state === 'held';
}

/** Finished items stay in the list (thumbnail only) for a week, then go. */
export const KEEP_DONE_MS = 7 * 24 * 60 * 60_000;
