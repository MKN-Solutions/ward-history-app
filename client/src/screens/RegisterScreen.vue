<script setup lang="ts">
// Request access: the member's name and a device label go to the ward's Users tab as a Pending row.
// No Google sign-in (many members only have a Church Account): the clerk approves the phone instead.
import { computed, ref } from 'vue';
import { deviceLabel, register } from '../api/ward';
import { diag } from '../shared/diagnostics';
import { updateWard, type WardRecord } from '../ward/wards';

const props = defineProps<{ ward: WardRecord }>();

const name = ref(props.ward.name);
/** New phones can upload at once (no waiting for the clerk) */
const open = computed(() => !!props.ward.info?.approveNewPhones);
const sending = ref(false);
const error = ref('');

async function send() {
  const n = name.value.trim();
  if (!n) {
    error.value = 'Please type your name.';
    return;
  }
  sending.value = true;
  error.value = '';
  const r = await register(props.ward.id, props.ward.token, n, deviceLabel());
  sending.value = false;
  if (r.kind === 'ok') {
    diag(`registration sent: ${r.data.status}`);
    updateWard(props.ward.id, { name: n, registration: r.data.status });
  } else if (r.kind === 'network') {
    error.value = 'No connection. Try again when you have signal.';
  } else if (r.code === 'rate_limited') {
    error.value = 'Many people are asking at once. Please try again in a few minutes.';
  } else {
    error.value = 'The ward could not take your request. Please try again.';
  }
}
</script>

<template>
  <main class="page">
    <form class="card" @submit.prevent="send">
      <h2>{{ open ? 'Share photos' : 'Ask to share photos' }}</h2>
      <p v-if="open">Type your name so the ward knows who shared the photos.</p>
      <p v-else>Your ward clerk approves each phone before it can upload. Type your name so they know it's you.</p>
      <label for="reg-name">Your name</label>
      <input
        id="reg-name"
        v-model="name"
        autocomplete="name"
        autocapitalize="words"
        maxlength="60"
        placeholder="e.g. Sister Jensen"
        required
      />
      <p v-if="error" class="error">{{ error }}</p>
      <button class="btn" type="submit" :disabled="sending">{{ sending ? 'Sending…' : open ? 'Start' : 'Send request' }}</button>
    </form>
  </main>
</template>
