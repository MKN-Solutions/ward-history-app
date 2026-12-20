<script setup lang="ts">
// The photos and videos on this phone for one ward: waiting, uploading, sent (kept a week as thumbnails), or refused.
import { computed } from 'vue';
import { STAGES } from './queueState';
import type { UploadQueue } from './uploadQueue';
import type { QueueItem } from './types';

const props = defineProps<{ queue: UploadQueue; ward: string }>();

const items = computed(() =>
  props.queue.state.items
    .filter((i) => i.ward === props.ward)
    .slice()
    .reverse(),
);
const hasDone = computed(() => items.value.some((i) => i.state === 'done'));
const hasWaiting = computed(() => items.value.some((i) => i.state === 'retry' || i.state === 'held'));

function when(it: QueueItem): string {
  const d = new Date(it.sentAt || it.capturedAt);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function length(it: QueueItem): string {
  const s = it.seconds || 0;
  return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
}

/** "Uploading… 40%" for a video on its way */
function status(it: QueueItem): string {
  if (it.state === 'done') return `${STAGES.done.label} · ${when(it)}`;
  // a video goes in 4 MB pieces: the percentage moves as each one lands (a short video is one piece: no %)
  if (it.state === 'uploading' && it.kind === 'video' && it.size && it.sent) {
    return `Uploading… ${Math.min(99, Math.round((it.sent / it.size) * 100))}%`;
  }
  return STAGES[it.state].label;
}

async function remove(it: QueueItem) {
  const sent = it.state === 'done';
  const what = it.kind === 'video' ? 'video' : 'photo';
  const q = sent
    ? 'Remove this from the list? The ward keeps its copy.'
    : `Delete this ${what} from your phone? It has not reached the ward and will be lost.`;
  if (confirm(q)) await props.queue.remove(it.id);
}
</script>

<template>
  <section v-if="items.length" class="card">
    <div class="list-head">
      <h3>On this phone</h3>
      <button v-if="hasWaiting" class="btn link small" type="button" @click="queue.retryNow({ ward })">Try again now</button>
      <button v-if="hasDone" class="btn link small" type="button" @click="queue.clearDone()">Clear uploaded</button>
    </div>
    <ul class="items">
      <li v-for="it in items" :key="it.id">
        <div class="thumb">
          <img v-if="it.thumb" :src="it.thumb" alt="" />
          <span v-if="it.kind === 'video'" class="badge">▶ {{ length(it) }}</span>
        </div>
        <div class="grow">
          <div class="what">{{ it.activity }} · {{ it.date }}</div>
          <div :class="['small', 'tone-' + STAGES[it.state].tone]">
            {{ status(it) }}
          </div>
          <div v-if="it.message && it.state !== 'done'" class="small muted">{{ it.message }}</div>
          <div v-if="it.state === 'rejected'" class="actions">
            <button class="btn link small" type="button" @click="queue.retryNow({ ward, rejected: true })">Send again</button>
          </div>
        </div>
        <button
          v-if="it.state !== 'uploading'"
          class="del"
          type="button"
          :aria-label="it.state === 'done' ? 'Remove from list' : it.kind === 'video' ? 'Delete video' : 'Delete photo'"
          @click="remove(it)"
        >
          ×
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.list-head { display: flex; align-items: center; gap: 8px; }
.list-head h3 { flex: 1; margin: 0; }
.items { list-style: none; margin: 10px 0 0; padding: 0; }
.items li { display: flex; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); }
.thumb { position: relative; width: 56px; height: 56px; border-radius: 8px; background: var(--line); flex: none; overflow: hidden; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.badge { position: absolute; left: 3px; bottom: 3px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 11px; font-weight: 600; border-radius: 4px; padding: 1px 4px; }
.grow { flex: 1; min-width: 0; }
.what { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.actions { margin-top: 2px; }
.actions .btn { padding: 4px 0; }
.del { background: none; border: 0; color: var(--muted); font-size: 24px; padding: 4px 8px; cursor: pointer; }
</style>
