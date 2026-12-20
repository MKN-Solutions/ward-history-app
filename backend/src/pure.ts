/**
 * Pure helpers: no Apps Script services, so they run under Vitest too.
 * Everything that decides "is this request acceptable" or "what is this file
 * called" lives here, so it can be tested without a Google account.
 */

export type ErrCode =
  | 'auth'
  | 'pending'
  | 'blocked'
  | 'duplicate'
  | 'invalid'
  | 'too_large'
  | 'rate_limited'
  | 'server';

export type Consent = 'social' | 'historyOnly';
export const CONSENTS: readonly Consent[] = ['social', 'historyOnly'];

export type DeviceStatus = 'ok' | 'pending' | 'blocked' | 'unknown';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MAX_NAME = 60;
export const MAX_NOTES = 2000;
export const MAX_DEVICE = 120;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** A real calendar date in YYYY-MM-DD form, between 1900 and next year. */
export function isIsoDate(v: unknown, now: Date = new Date()): v is string {
  if (typeof v !== 'string') return false;
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > now.getFullYear() + 1) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Trim, collapse control characters, cap length. Returns '' for non-strings. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

/**
 * A value typed into a Sheet cell must not start a formula (=, +, -, @):
 * the clerk opens these tabs, and a name like "=IMPORTXML(...)" would run.
 */
export function sheetSafe(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

/** "Christmas Party!" -> "ChristmasParty"; never empty. */
export function compactName(activity: string): string {
  const out = activity
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return out.slice(0, 40) || 'Activity';
}

/** Folder name for one date + activity: "2026-12-07 Christmas Party". */
export function activityFolderName(date: string, activity: string): string {
  const safe = activity.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${date} ${safe || 'Activity'}`;
}

/** File name that sorts chronologically: "2026-12-07_ChristmasParty_001.jpg". */
export function itemFileName(date: string, activity: string, seq: number, ext: string): string {
  const n = String(Math.max(1, Math.floor(seq))).padStart(3, '0');
  return `${date}_${compactName(activity)}_${n}.${ext}`;
}

/** JPEG files start FF D8 FF. Works on Apps Script's signed bytes too. */
export function looksLikeJpeg(bytes: ArrayLike<number>): boolean {
  return bytes.length > 3 && (bytes[0] & 0xff) === 0xff && (bytes[1] & 0xff) === 0xd8 && (bytes[2] & 0xff) === 0xff;
}

/** Decoded byte size of a base64 string, without decoding it. */
export function base64Size(b64: string): number {
  const len = b64.length;
  if (len === 0) return 0;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((len * 3) / 4) - pad;
}

export function parseActivityTypes(v: unknown): string[] {
  if (typeof v !== 'string') return [];
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (const raw of v.split(',')) {
    const t = cleanText(raw, 60);
    const k = t.toLowerCase();
    if (t && !seen[k]) {
      seen[k] = true;
      out.push(t);
    }
  }
  return out;
}

/** A yes/no setting: blank means the default; "no", "false", "0" or "off" mean no, anything else yes. */
export function settingYes(v: unknown, dflt: boolean): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return dflt;
  return !['no', 'n', 'false', '0', 'off'].includes(s);
}

/** CSS color the client will accept: #rgb or #rrggbb, else a default. */
export function cleanColor(v: unknown, fallback = '#1f5f8b'): string {
  return typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim()) ? v.trim() : fallback;
}

/** Web app URL ".../macros/s/<id>/exec" -> id. */
export function deploymentIdFromUrl(url: string): string | null {
  const m = /\/macros\/s\/([A-Za-z0-9_-]+)\/(exec|dev)/.exec(url);
  return m ? m[1] : null;
}

/**
 * What the clerk pastes into "Set web app URL": the Web app URL from Deploy -> Manage deployments
 * (".../macros/s/<id>/exec", or ".../a/macros/<domain>/s/<id>/exec" on Google Workspace), or just the
 * deployment ID. A "/dev" test URL is refused: it only works for the script's owner.
 */
export function parseWebAppUrl(text: string): string | null {
  const t = String(text || '').trim();
  const m = /\/macros\/(?:s|[^/]+\/s)\/([A-Za-z0-9_-]{20,})\/exec(?:[?#].*)?$/.exec(t);
  if (m) return m[1];
  return /^AKfy[A-Za-z0-9_-]{20,}$/.test(t) ? t : null;
}

export function wardLink(appUrl: string, deploymentId: string): string {
  const base = appUrl.endsWith('/') ? appUrl : appUrl + '/';
  return `${base}?w=${encodeURIComponent(deploymentId)}`;
}

/** Map the Users-tab Status cell to a device status. */
export function statusFromCell(cell: unknown): DeviceStatus {
  const s = String(cell || '').trim().toLowerCase();
  if (s === 'approved') return 'ok';
  if (s === 'blocked') return 'blocked';
  return 'pending';
}

export interface UploadFields {
  id: string;
  token: string;
  activity: string;
  date: string;
  notes: string;
  consent: Consent;
}

/**
 * Validates the shared fields of an upload. The activity must be one the
 * ward offers, so a tampered client can't invent folders.
 */
export function validateUploadFields(
  d: Record<string, unknown>,
  activityTypes: string[],
  now: Date = new Date(),
): UploadFields | null {
  if (!isUuid(d.id) || !isUuid(d.token)) return null;
  if (!isIsoDate(d.date, now)) return null;
  const activity = cleanText(d.activity, 60);
  const match = activityTypes.filter((a) => a.toLowerCase() === activity.toLowerCase())[0];
  if (!match) return null;
  const consent = CONSENTS.indexOf(d.consent as Consent) >= 0 ? (d.consent as Consent) : null;
  if (!consent) return null;
  return {
    id: d.id,
    token: d.token,
    activity: match,
    date: d.date,
    notes: cleanText(d.notes, MAX_NOTES),
    consent,
  };
}
