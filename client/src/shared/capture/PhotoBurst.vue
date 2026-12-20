<script setup lang="ts">
// Several photos in one go.
// A full-screen live camera that stays open: each shutter tap adds a photo (a thumbnail strip and a count),
// Done hands them all back. Photos only: no sound, no recording, no rotation lock, so it opens quickly on
// cheap tablets. If the live camera can't open, the caller falls back to the phone's camera app.
import { nextTick, onBeforeUnmount, ref } from 'vue';
import { beginBusy } from '../activity';
import { diag } from '../diagnostics';

const props = withDefaults(
  defineProps<{
    /** JPEG quality (the app shrinks each photo again before saving) */
    quality?: number;
    /** The size asked of the camera (it gives what it can) */
    width?: number;
    height?: number;
  }>(),
  { quality: 0.8, width: 1920, height: 1440 },
);
const emit = defineEmits<{
  /** Done: the photos taken, in order (none if closed without any) */
  done: [photos: File[]];
  /** The live camera couldn't open: why, for the caller to fall back to the camera app */
  failed: [message: string];
}>();

const videoEl = ref<HTMLVideoElement | null>(null);
const live = ref(false);
const opening = ref(false);
const flash = ref(false);
const shots = ref<Array<{ file: File; thumb: string }>>([]);

let stream: MediaStream | null = null;
/** Photos still being turned into JPEGs (Done waits for them) */
let pending = 0;
let endBusy: (() => void) | null = null;

/** Opens the camera (call from a tap) */
async function open(): Promise<void> {
  if (opening.value || live.value) return;
  opening.value = true;
  shots.value = [];
  diag('photos: open tapped');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: props.width }, height: { ideal: props.height } },
      audio: false,
    });
    live.value = true;
    endBusy = beginBusy(); // an app update waits until the photos are handed over
    document.documentElement.classList.add('camera-open'); // no page scrolling behind the camera
    await nextTick();
    if (videoEl.value) {
      videoEl.value.srcObject = stream;
      await videoEl.value.play();
    }
    diag('photos: camera on');
  } catch (e) {
    stop();
    const name = e instanceof Error ? e.name : 'Error';
    diag(`photos: camera failed (${name})`);
    emit(
      'failed',
      name === 'NotAllowedError'
        ? 'denied'
        : 'unavailable',
    );
  } finally {
    opening.value = false;
  }
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** One photo; the camera stays open */
function shoot(): void {
  const v = videoEl.value;
  if (!v || !v.videoWidth) return;
  const canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  canvas.getContext('2d')?.drawImage(v, 0, 0);
  const small = document.createElement('canvas');
  small.width = 96;
  small.height = Math.round((96 * v.videoHeight) / v.videoWidth);
  small.getContext('2d')?.drawImage(v, 0, 0, small.width, small.height);
  const thumb = small.toDataURL('image/jpeg', 0.6);
  flash.value = true;
  window.setTimeout(() => (flash.value = false), 120);
  const n = shots.value.length + 1;
  const name = `photo-${stamp(new Date())}-${n}.jpg`;
  pending++;
  canvas.toBlob(
    (blob) => {
      pending--;
      if (!blob) return;
      shots.value.push({ file: new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() }), thumb });
      diag(`photos: ${shots.value.length} taken`);
    },
    'image/jpeg',
    props.quality,
  );
}

/** Takes back the last photo */
function undo(): void {
  shots.value.pop();
}

/** Switches the camera off and leaves full screen */
function stop(): void {
  live.value = false;
  document.documentElement.classList.remove('camera-open');
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  endBusy?.();
  endBusy = null;
}

/** Done (or ✕ with photos taken: they're kept, as Done) */
async function finish(): Promise<void> {
  // The last shot may still be turning into a JPEG
  for (let i = 0; pending > 0 && i < 50; i++) await new Promise((r) => window.setTimeout(r, 50));
  const photos = shots.value.map((s) => s.file);
  stop();
  shots.value = [];
  diag(`photos: done, ${photos.length}`);
  emit('done', photos);
}

defineExpose({ open, opening });
onBeforeUnmount(stop);
</script>

<template>
  <Teleport to="body">
    <div v-if="live" class="burst" role="dialog" aria-label="Camera: take photos">
      <video ref="videoEl" playsinline muted></video>
      <div v-if="flash" class="flash" aria-hidden="true"></div>

      <div class="top">
        <span class="count" role="status">{{ shots.length ? (shots.length === 1 ? '1 photo' : `${shots.length} photos`) : 'Tap the white button' }}</span>
        <button v-if="shots.length" type="button" class="pill" @click="undo">Undo last</button>
      </div>

      <div v-if="shots.length" class="strip" aria-hidden="true">
        <img v-for="(s, i) in shots.slice(-6)" :key="i" :src="s.thumb" alt="" />
      </div>

      <div class="controls">
        <button type="button" class="pill cancel" @click="void finish()">{{ shots.length ? 'Done' : 'Close' }}</button>
        <button type="button" class="shutter" aria-label="Take a photo" @click="shoot"><span></span></button>
        <span class="spacer" aria-hidden="true"></span>
        <span class="tip">{{ shots.length ? 'Keep tapping for more. Tap Done when finished.' : 'Take as many as you like' }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.burst {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: #000;
  color: #fff;
}
.burst video {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.flash {
  position: absolute;
  inset: 0;
  background: #fff;
  opacity: 0.5;
  pointer-events: none;
}
.top {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top));
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.count {
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  font-weight: 700;
}
.pill {
  min-height: 44px;
  padding: 0 18px;
  border: 0;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.strip {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: calc(150px + env(safe-area-inset-bottom));
  display: flex;
  gap: 6px;
  justify-content: center;
}
.strip img {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border: 2px solid #fff;
  border-radius: 6px;
}
.controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(24px + env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 0 20px;
}
.tip {
  grid-column: 1 / -1;
  justify-self: center;
  margin-top: 8px;
  font-size: 15px;
  font-weight: 600;
  text-shadow: 0 1px 2px #000;
}
.cancel {
  justify-self: start;
  background: var(--primary);
}
.shutter {
  width: 76px;
  height: 76px;
  border: 4px solid #fff;
  border-radius: 50%;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.shutter span {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: #fff;
}
.shutter:active span {
  transform: scale(0.9);
}
</style>
