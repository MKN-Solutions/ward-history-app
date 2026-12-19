<script setup lang="ts">
// Waiting for the clerk (or blocked). Checks again when the app comes back to the front, every 30 s while
// on screen, and on "Check again".
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { refreshRegistration } from '../ward/wardInfo';
import type { WardRecord } from '../ward/wards';

const props = defineProps<{ ward: WardRecord; canCapture: boolean }>();
const emit = defineEmits<{ capture: [] }>();

const checking = ref(false);
const offline = ref(false);

async function check() {
  if (checking.value) return;
  checking.value = true;
  offline.value = (await refreshRegistration(props.ward.id)) === null;
  checking.value = false;
}

function onVisible() {
  if (document.visibilityState === 'visible') void check();
}
let timer = 0;
onMounted(() => {
  void check();
  document.addEventListener('visibilitychange', onVisible);
  timer = window.setInterval(() => document.visibilityState === 'visible' && void check(), 30_000);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible);
  window.clearInterval(timer);
});
</script>

<template>
  <main class="page">
    <div v-if="ward.registration === 'blocked'" class="card">
      <h2>This phone can't upload</h2>
      <p>The ward has turned off uploads from this phone. If you think that's a mistake, speak to your ward clerk.</p>
    </div>
    <div v-else class="card">
      <h2>Waiting for approval</h2>
      <p>
        Your request went to the ward clerk as <b>{{ ward.name || 'you' }}</b>. Once they approve this phone you
        can share photos.
      </p>
      <p class="muted small">You can take photos now: they'll be kept on this phone and sent once you're approved.</p>
      <button class="btn" type="button" @click="emit('capture')" v-if="canCapture">Take photos now</button>
      <button class="btn secondary" type="button" :disabled="checking" @click="check">
        {{ checking ? 'Checking…' : 'Check again' }}
      </button>
      <p v-if="offline" class="muted small">No connection right now: checked again when there is.</p>
    </div>
  </main>
</template>
