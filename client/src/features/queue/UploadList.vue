<script setup lang="ts">
// The photos on this phone for one ward: waiting, uploading, sent (kept a week as thumbnails), or refused.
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

async function remove(it: QueueItem) {
  const sent = it.state === 'done';
  const q = sent
    ? 'Remove this from the list? The ward keeps its copy.'
    : 'Delete this photo from your phone? It has not reached the ward and will be lost.';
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
        <img :src="it.thumb" alt="" />
        <div class="grow">
          <div class="what">{{ it.activity }} · {{ it.date }}</div>
          <div :class="['small', 'tone-' + STAGES[it.state].tone]">
            {{ STAGES[it.state].label + (it.state === 'done' ? ' · ' + when(it) : '') }}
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
          :aria-label="it.state === 'done' ? 'Remove from list' : 'Delete photo'"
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
.items img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; background: var(--line); flex: none; }
.grow { flex: 1; min-width: 0; }
.what { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.actions { margin-top: 2px; }
.actions .btn { padding: 4px 0; }
.del { background: none; border: 0; color: var(--muted); font-size: 24px; padding: 4px 8px; cursor: pointer; }
</style>
