/**
 * Device registry. A device is a random UUID the app made at first launch;
 * new phones are approved at once (Settings approveNewPhones, on by default) or wait for the clerk, who can
 * block any phone in the Users tab. Every write is checked.
 */
import { TAB_USERS, U } from './config';
import { DeviceStatus, ErrCode, MAX_DEVICE, MAX_NAME, cleanText, isUuid, settingYes, sheetSafe, statusFromCell } from './pure';
import { findUserRow, settingNumber, settings, tab } from './sheet';

/** `detail`: on a server error, a short reason for the phone's diagnostics (no secrets: an error message or a Drive status) */
export type Reply = { ok: true; [k: string]: unknown } | { ok: false; err: ErrCode; detail?: string };

const REGISTER_LIMIT_PER_10_MIN = 20;

function withLock<T>(fn: () => T): T {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** Counts calls under a key in a 10-minute bucket. True when over the limit. */
export function overLimit(key: string, limit: number): boolean {
  const cache = CacheService.getScriptCache();
  const bucket = `rl:${key}:${Math.floor(Date.now() / 600000)}`;
  const n = Number(cache.get(bucket) || '0') + 1;
  cache.put(bucket, String(n), 660);
  return n > limit;
}

function publicStatus(s: DeviceStatus): 'pending' | 'approved' | 'blocked' {
  return s === 'ok' ? 'approved' : s === 'blocked' ? 'blocked' : 'pending';
}

export function register(d: Record<string, unknown>): Reply {
  if (!isUuid(d.token)) return { ok: false, err: 'invalid' };
  const name = cleanText(d.name, MAX_NAME);
  const device = cleanText(d.device, MAX_DEVICE);
  if (!name) return { ok: false, err: 'invalid' };

  return withLock<Reply>(() => {
    const found = findUserRow(d.token as string);
    const sh = tab(TAB_USERS);
    if (found) {
      // Same device again: keep the clerk's decision, refresh the label.
      sh.getRange(found.row, U.name, 1, 2).setValues([[sheetSafe(name), sheetSafe(device)]]);
      sh.getRange(found.row, U.lastSeen).setValue(new Date());
      return { ok: true, status: publicStatus(statusFromCell(found.values[U.status - 1])) };
    }
    // Only new rows count towards the limit, so a leaked link can't flood the tab.
    if (overLimit('register', REGISTER_LIMIT_PER_10_MIN)) return { ok: false, err: 'rate_limited' };
    const now = new Date();
    const approve = settingYes(settings().approveNewPhones, true);
    sh.appendRow([sheetSafe(name), sheetSafe(device), d.token, approve ? 'Approved' : 'Pending', now, now, 0]);
    return { ok: true, status: approve ? 'approved' : 'pending' };
  });
}

export function checkDevice(token: unknown): DeviceStatus {
  if (!isUuid(token)) return 'unknown';
  const found = findUserRow(token);
  if (!found) return 'unknown';
  return statusFromCell(found.values[U.status - 1]);
}

export function status(d: Record<string, unknown>): Reply {
  const s = checkDevice(d.token);
  if (s === 'unknown') return { ok: false, err: 'auth' };
  return { ok: true, status: publicStatus(s) };
}

/** Name of an approved device, for the Log. */
export function submitterName(token: string): string {
  const found = findUserRow(token);
  return found ? String(found.values[U.name - 1] || '') : '';
}

/** After a successful upload: last seen + upload count. */
export function noteUpload(token: string): void {
  withLock(() => {
    const found = findUserRow(token);
    if (!found) return;
    const sh = tab(TAB_USERS);
    sh.getRange(found.row, U.lastSeen).setValue(new Date());
    sh.getRange(found.row, U.uploads).setValue(Number(found.values[U.uploads - 1] || 0) + 1);
  });
}

/** Runs a write only for an approved device (no rate limit: for the chunks of one video). */
export function guardDevice(d: Record<string, unknown>, fn: (d: Record<string, unknown>) => Reply): Reply {
  const s = checkDevice(d.token);
  if (s === 'unknown') return { ok: false, err: 'auth' };
  if (s === 'pending') return { ok: false, err: 'pending' };
  if (s === 'blocked') return { ok: false, err: 'blocked' };
  return fn(d);
}

/** Runs a write only for an approved, not rate-limited device. */
export function guard(d: Record<string, unknown>, fn: (d: Record<string, unknown>) => Reply): Reply {
  const s = checkDevice(d.token);
  if (s === 'unknown') return { ok: false, err: 'auth' };
  if (s === 'pending') return { ok: false, err: 'pending' };
  if (s === 'blocked') return { ok: false, err: 'blocked' };
  if (overLimit('t:' + d.token, settingNumber('rateLimitPer10Min', 30))) return { ok: false, err: 'rate_limited' };
  return fn(d);
}

export { withLock };
