<script setup lang="ts">
// The video camera, full screen: a big red button to start, the same to stop, and a clock that shows how much of
// the 2 minutes is left. At 2:00 it stops by itself and says so. It records MP4 (it plays everywhere),
// switches the camera off only once the recorder has all of the file, and holds app updates while recording.
//
// The screen calls open(). Where this browser can't record MP4, or the camera can't be opened, it emits `failed`
// and the screen falls back to the phone's own camera app.
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { beginBusy } from '../activity';
import { diag } from '../diagnostics';
import { browserVideoFormat } from './videoFormat';

export interface RecordedVideo {
  blob: Blob;
  mime: string;
  seconds: number;
  thumb: string;
}

const props = withDefaults(defineProps<{ maxSeconds?: number; bitrate?: number }>(), {
  maxSeconds: 120,
  // 1.5 Mbit/s at 720p: a 2-minute video is about 25 MB, small enough to upload on a phone connection
  bitrate: 1_500_000,
});
const emit = defineEmits<{
  recorded: [video: RecordedVideo];
  failed: [message: string];
}>();

const videoEl = ref<HTMLVideoElement | null>(null);
const live = ref(false);
const opening = ref(false);
const recording = ref(false);
const seconds = ref(0);
const stoppedAtLimit = ref(false);
const format = browserVideoFormat();

let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let parts: Blob[] = [];
let timer = 0;
let endBusy: (() => void) | null = null;
let gone = false;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const left = computed(() => Math.max(0, props.maxSeconds - seconds.value));
const nearlyDone = computed(() => recording.value && left.value <= 15);

async function open(): Promise<void> {
  if (opening.value || live.value) return;
  if (!format.supported || !navigator.mediaDevices?.getUserMedia) {
    emit('failed', 'no-recorder');
    return;
  }
  opening.value = true;
  stoppedAtLimit.value = false;
  try {
    const opened = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: true,
    });
    if (gone) {
      opened.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = opened;
    live.value = true;
    document.documentElement.classList.add('camera-open');
    await nextTick();
    if (videoEl.value) {
      videoEl.value.srcObject = stream;
      await videoEl.value.play();
    }
    diag('video camera: on');
  } catch (e) {
    const name = e instanceof Error ? e.name : 'Error';
    diag(`video camera: failed (${name})`);
    close();
    emit('failed', name === 'NotAllowedError' ? 'denied' : 'unavailable');
  } finally {
    opening.value = false;
  }
}

function close(): void {
  const closing = stream;
  stream = null;
  live.value = false;
  document.documentElement.classList.remove('camera-open');
  closing?.getTracks().forEach((t) => t.stop());
}

/** ✕: back without recording (while recording, Stop first) */
function cancel(): void {
  if (!recording.value) close();
}

function thumbnail(): string {
  const v = videoEl.value;
  if (!v || !v.videoWidth) return '';
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = Math.round((160 * v.videoHeight) / v.videoWidth);
  canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.6);
}

function start(): void {
  if (!stream || recording.value) return;
  const thumb = thumbnail();
  parts = [];
  recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: props.bitrate });
  const mime = (recorder.mimeType || format.mimeType).split(';')[0] || 'video/mp4';
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(parts, { type: mime });
    parts = [];
    diag(`video: recorded ${(blob.size / 1_048_576).toFixed(1)} MB, ${seconds.value} s`);
    endBusy?.();
    endBusy = null;
    close(); // the camera goes off only now: the recorder has all of the file
    if (blob.size) emit('recorded', { blob, mime, seconds: seconds.value, thumb });
  };
  endBusy = beginBusy(); // an app update must not interrupt a recording
  recorder.start(1000);
  recording.value = true;
  seconds.value = 0;
  timer = window.setInterval(() => {
    seconds.value++;
    if (seconds.value >= props.maxSeconds) {
      stoppedAtLimit.value = true;
      diag('video: 2-minute limit reached');
      stop();
    }
  }, 1000);
  diag('video: recording');
}

function stop(): void {
  window.clearInterval(timer);
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  recording.value = false;
}

defineExpose({ open, stoppedAtLimit });

onBeforeUnmount(() => {
  gone = true;
  stop();
  close();
  endBusy?.();
});
</script>

<template>
  <Teleport to="body">
    <div v-if="live" class="camera" role="dialog" aria-label="Video camera" @keydown.esc="cancel">
      <video ref="videoEl" playsinline muted></video>

      <div class="top">
        <button v-if="!recording" class="close" type="button" aria-label="Close the camera" @click="cancel">✕</button>
        <span v-if="recording" class="rec" :class="{ soon: nearlyDone }" role="status">
          ● {{ clock(seconds) }} <span class="left">· {{ clock(left) }} left</span>
        </span>
        <span v-else class="tip">Up to 2 minutes. Tap the red button to start.</span>
      </div>

      <div class="controls">
        <button v-if="recording" class="shutter stop" type="button" aria-label="Stop recording" @click="stop">
          <span></span>
        </button>
        <button v-else class="shutter" type="button" aria-label="Start recording" @click="start"><span></span></button>
        <span class="label" aria-hidden="true">{{ recording ? 'Tap to stop' : 'Tap to record' }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.camera {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: #000;
  display: flex;
  flex-direction: column;
}
video {
  flex: 1;
  width: 100%;
  min-height: 0;
  object-fit: contain;
  background: #000;
}
.top {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 12px);
  left: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: #fff;
}
.close {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 0;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 22px;
  cursor: pointer;
}
.tip {
  background: rgba(0, 0, 0, 0.55);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 15px;
}
.rec {
  margin: 0 auto;
  background: rgba(0, 0, 0, 0.6);
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 18px;
  font-weight: 700;
  color: #ff5a5f;
  font-variant-numeric: tabular-nums;
}
.rec .left {
  color: #fff;
  font-weight: 500;
}
.rec.soon .left {
  color: #ffd166;
}
.controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(env(safe-area-inset-bottom) + 20px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.shutter {
  width: 78px;
  height: 78px;
  border-radius: 50%;
  border: 5px solid #fff;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;
}
.shutter span {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: #e5484d;
  transition: all 0.15s ease;
}
.shutter.stop span {
  width: 30px;
  height: 30px;
  border-radius: 6px;
}
.label {
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  text-shadow: 0 1px 2px #000;
}
</style>
