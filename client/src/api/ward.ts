/**
 * The ward script's actions, typed. Upload lives with the queue
 * (features/queue), which is the only code that sends media.
 */
import { OkReply, StatusReply, WardInfo, type Consent } from './contracts';
import { getJson, post } from './client';

export function fetchInfo(wardId: string) {
  return getJson(wardId, '?action=info', WardInfo, 20_000);
}

export function register(wardId: string, token: string, name: string, device: string) {
  return post(wardId, { action: 'register', token, name, device }, StatusReply, 30_000);
}

export function fetchStatus(wardId: string, token: string) {
  return post(wardId, { action: 'status', token }, StatusReply, 20_000);
}

export interface UploadBody {
  id: string;
  token: string;
  activity: string;
  date: string;
  notes: string;
  consent: Consent;
  /** base64 JPEG, no data: prefix */
  photo: string;
}

export function uploadPhoto(wardId: string, body: UploadBody) {
  return post(wardId, { action: 'upload', ...body }, OkReply);
}

/** "iPhone · Safari", "Android · Chrome": a label for the clerk, not an identity. */
export function deviceLabel(ua: string = navigator.userAgent): string {
  const os = /iPad|Macintosh.*Mobile|Macintosh(?=.*\bVersion\/)/.test(ua) && navigator.maxTouchPoints > 1
    ? 'iPad'
    : /iPhone|iPod/.test(ua)
      ? 'iPhone'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X/.test(ua)
            ? 'Mac'
            : 'Other';
  const browser = /EdgA?\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /CriOS|Chrome\//.test(ua)
        ? 'Chrome'
        : /FxiOS|Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  return `${os} · ${browser}`;
}
