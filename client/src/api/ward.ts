/**
 * The ward script's actions, typed. Upload lives with the queue
 * (features/queue), which is the only code that sends media.
 */
import { OkReply, StatusReply, VideoReply, WardInfo, type Consent } from './contracts';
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

export type VideoStartBody = Omit<UploadBody, 'photo'> & { mime: string; size: number; seconds: number };

/** Opens (or finds) the video's upload: answers the next byte to send. */
export function videoStart(wardId: string, body: VideoStartBody) {
  return post(wardId, { action: 'videoStart', ...body }, VideoReply);
}

/** One chunk of a video (4 MB, the last one less): answers the next byte, or done. */
export function videoChunk(wardId: string, body: { id: string; token: string; offset: number; data: string }) {
  return post(wardId, { action: 'videoChunk', ...body }, VideoReply, 90_000);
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
