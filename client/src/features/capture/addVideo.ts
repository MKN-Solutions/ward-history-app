// A recorded or chosen video -> the upload queue. Videos aren't shrunk (re-encoding on a phone is slow and
// drains the battery); the recorder already makes them small, and a chosen one is checked for length and size.
import { beginBusy } from '../../shared/activity';
import { diag } from '../../shared/diagnostics';
import { protectStorage, storage } from '../../shared/device/storage';
import type { UploadQueue } from '../queue/uploadQueue';
import type { CapturePrefs } from './capturePrefs';

/** 2 minutes, plus a second for a recorder or camera app that stops a moment late */
export const MAX_VIDEO_SECONDS = 121;
/** The ward's default limit (Settings maxVideoMB) */
export const MAX_VIDEO_MB = 100;

export interface VideoFileInfo {
  /** Length in seconds, rounded; 0 if the phone couldn't tell */
  seconds: number;
  /** 160 px JPEG data URL, '' if no frame could be drawn */
  thumb: string;
}

/** A chosen (or camera-app) video's length and a small picture of its start. Gives up after 8 seconds. */
export function videoFileInfo(file: Blob): Promise<VideoFileInfo> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let seconds = 0;
    let done = false;
    const finish = (thumb: string) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      v.removeAttribute('src');
      v.load();
      resolve({ seconds, thumb });
    };
    const timer = window.setTimeout(() => finish(''), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      seconds = isFinite(v.duration) ? Math.round(v.duration) : 0;
      // a frame a little way in: the very first is often black
      v.currentTime = Math.min(0.5, v.duration / 2 || 0);
    };
    v.onseeked = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = v.videoWidth ? Math.round((160 * v.videoHeight) / v.videoWidth) : 90;
        canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.6));
      } catch {
        finish('');
      }
    };
    v.onerror = () => {
      window.clearTimeout(timer);
      finish('');
    };
    v.src = url;
  });
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
}

/** Why a video can't be sent, in words for the member, or '' if it's fine. */
export function videoProblem(size: number, seconds: number): string {
  if (seconds > MAX_VIDEO_SECONDS) {
    return `That video is ${clock(seconds)} long. Videos can be up to 2 minutes: trim it in your phone's Photos app, then choose it again.`;
  }
  if (size > MAX_VIDEO_MB * 1024 * 1024) {
    return `That video is too large (${Math.round(size / 1_048_576)} MB). Record it in this app instead, or trim it shorter.`;
  }
  return '';
}

export async function addVideo(
  queue: UploadQueue,
  ward: string,
  video: Blob,
  info: { mime: string; seconds: number; thumb: string },
  prefs: CapturePrefs,
  notes: string,
): Promise<string> {
  const endBusy = beginBusy();
  if (!storage.persisted) void protectStorage();
  try {
    const item = await queue.add(
      {
        id: crypto.randomUUID(),
        ward,
        kind: 'video',
        mime: info.mime || video.type || 'video/mp4',
        seconds: info.seconds,
        activity: prefs.activity,
        date: prefs.date,
        notes: notes.trim(),
        consent: prefs.consent,
        thumb: info.thumb,
        size: video.size,
      },
      video,
    );
    diag(`video added: ${(video.size / 1_048_576).toFixed(1)} MB, ${info.seconds} s`);
    return item.id;
  } finally {
    endBusy();
  }
}
