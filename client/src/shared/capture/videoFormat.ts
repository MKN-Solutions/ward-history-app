// Videos are recorded as MP4 (plays everywhere, including Drive's preview). Pick the best MP4 the browser can
// record; if it can't record MP4 at all, say so, and the capture screen uses the phone's own camera app instead.

export interface VideoFormat {
  mimeType: string;
  ext: 'mp4';
  supported: boolean;
}

const MP4_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', // H.264 baseline + AAC: widest playback support
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

export function pickVideoFormat(isTypeSupported: (type: string) => boolean): VideoFormat {
  const mimeType = MP4_CANDIDATES.find((t) => {
    try {
      return isTypeSupported(t);
    } catch {
      return false;
    }
  });
  return mimeType ? { mimeType, ext: 'mp4', supported: true } : { mimeType: '', ext: 'mp4', supported: false };
}

export function browserVideoFormat(): VideoFormat {
  if (typeof MediaRecorder === 'undefined') return { mimeType: '', ext: 'mp4', supported: false };
  return pickVideoFormat((t) => MediaRecorder.isTypeSupported(t));
}
