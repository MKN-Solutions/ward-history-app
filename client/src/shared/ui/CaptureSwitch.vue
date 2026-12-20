<script setup lang="ts">
// One button for photos and video: a pill with a knob. The knob on the left (white) takes photos; slid to the
// right (red) it records video. Slide the knob, or tap the icon on the other side, to switch; tap the knob to
// capture. Arrow keys switch too. The mode is the screen's (v-model).
import { computed, ref } from 'vue';
import CaptureIcon from './CaptureIcon.vue';

export type CaptureMode = 'photo' | 'video';

const mode = defineModel<CaptureMode>({ required: true });
const props = defineProps<{ disabled?: boolean }>();
const emit = defineEmits<{ capture: [mode: CaptureMode] }>();

const track = ref<HTMLElement | null>(null);
/** How far the knob is being dragged (px; + to the right), while a finger is on it */
const drag = ref(0);
const dragging = ref(false);
let startX = 0;
let moved = false;
/** How far the knob travels from one end to the other */
let travel = 0;

const knobLabel = computed(() => (mode.value === 'photo' ? 'Take a photo' : 'Record a video'));
const otherLabel = computed(() => (mode.value === 'photo' ? 'Switch to video' : 'Switch to photos'));

function setMode(m: CaptureMode): void {
  if (!props.disabled) mode.value = m;
}

function down(e: PointerEvent): void {
  if (props.disabled) return;
  const knob = e.currentTarget as HTMLElement;
  knob.setPointerCapture(e.pointerId);
  startX = e.clientX;
  moved = false;
  dragging.value = true;
  drag.value = 0;
  travel = track.value ? track.value.clientWidth - knob.offsetWidth - 4 : 56;
}

function move(e: PointerEvent): void {
  if (!dragging.value) return;
  const dx = e.clientX - startX;
  if (Math.abs(dx) > 8) moved = true;
  // only toward the other end, and no further
  drag.value = mode.value === 'photo' ? Math.min(Math.max(dx, 0), travel) : Math.max(Math.min(dx, 0), -travel);
}

/** A slide ends with a click on the knob too: that one isn't a capture */
let slid = false;

function up(): void {
  if (!dragging.value) return;
  dragging.value = false;
  slid = moved;
  // slid far enough: switches (a slide back or a short one: stays)
  if (moved && Math.abs(drag.value) > travel / 3) setMode(mode.value === 'photo' ? 'video' : 'photo');
  drag.value = 0;
}

/** A tap, Enter or Space (screen readers too): capture */
function click(): void {
  if (slid) {
    slid = false;
    return;
  }
  if (!props.disabled) emit('capture', mode.value);
}

function cancel(): void {
  dragging.value = false;
  drag.value = 0;
}

function key(e: KeyboardEvent): void {
  if (e.key === 'ArrowRight') setMode('video');
  else if (e.key === 'ArrowLeft') setMode('photo');
  else return;
  e.preventDefault();
}
</script>

<template>
  <div class="capture-switch" :class="{ disabled: props.disabled }">
    <span class="hint" aria-hidden="true">Slide to switch · tap to capture</span>
    <div ref="track" class="track" :class="mode" role="group" aria-label="Photo or video" @keydown="key">
      <!-- the other side's icon: tapping it switches -->
      <button
        type="button"
        class="other"
        :class="mode === 'photo' ? 'right' : 'left'"
        :aria-label="otherLabel"
        :disabled="props.disabled"
        @click="setMode(mode === 'photo' ? 'video' : 'photo')"
      >
        <CaptureIcon :kind="mode === 'photo' ? 'video' : 'photo'" />
      </button>
      <!-- the knob: tap to capture, slide to switch -->
      <button
        type="button"
        class="knob"
        :class="[mode, { dragging }]"
        :style="drag ? { transform: `translateX(${drag}px)` } : undefined"
        :aria-label="knobLabel"
        :disabled="props.disabled"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="cancel"
        @click="click"
      >
        <!-- the mode's own icon shows through the knob: which mode it's in, at a glance -->
        <span>
          <CaptureIcon :kind="mode" />
        </span>
      </button>
    </div>
    <!-- what each side is, under it; the mode it's in stands out -->
    <span class="name" aria-hidden="true">
      <b :class="{ on: mode === 'photo' }">Photo</b>
      <b :class="{ on: mode === 'video' }">Video</b>
    </span>
  </div>
</template>

<style scoped>
.capture-switch {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.capture-switch.disabled {
  opacity: 0.5;
}
/* A dark pill, as a camera's own control, in light and dark themes alike */
.track {
  position: relative;
  width: 124px;
  height: 46px;
  border-radius: 23px;
  background: #3a3f46;
  border: 1px solid #555c66;
  touch-action: none; /* the knob slides; the page doesn't scroll under the finger */
}
.knob {
  position: absolute;
  top: 2px;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  border: 0;
  background: #fff;
  cursor: pointer;
  transition:
    left 0.18s ease,
    transform 0.18s ease,
    background 0.18s ease;
}
.knob.dragging {
  transition: none;
}
.knob.photo {
  left: 2px;
}
.knob.video {
  left: calc(100% - 42px);
  background: #fff;
}
/* photo: a white shutter with a thin ring, the camera showing through; video: a red dot in a white ring (the
   drawing), the video camera showing through */
.knob span {
  position: absolute;
  inset: 4px;
  border-radius: 50%;
  border: 2px solid #2a2e33;
  background: #fff;
  display: grid;
  place-items: center;
  transition: background 0.18s ease;
}
.knob.video span {
  inset: 3px;
  border: 0;
  background: #e5484d;
}
.knob span svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: #2a2e33;
  stroke-width: 1.8;
  stroke-linejoin: round;
  opacity: 0.55;
}
.knob.video span svg {
  stroke: #fff;
  opacity: 0.85;
}
.knob:focus-visible {
  outline: 3px solid var(--primary);
  outline-offset: 2px;
}
.other {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 62px;
  padding: 0;
  border: 0;
  background: none;
  color: #b8c0ca;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.other.right {
  right: 0;
}
.other.left {
  left: 0;
}
.other svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linejoin: round;
}
.hint {
  /* the text colour, solid: grey didn't stand out, and people need to see what to do */
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
}
.name {
  display: flex;
  justify-content: space-between;
  width: 124px; /* the pill's width: each word under its end */
  font-size: 14px;
  color: var(--muted);
  white-space: nowrap;
}
.name b {
  width: 46px; /* centred under the knob's two places */
  text-align: center;
  font-weight: 500;
}
.name b.on {
  font-weight: 700;
  color: var(--text);
}
</style>
