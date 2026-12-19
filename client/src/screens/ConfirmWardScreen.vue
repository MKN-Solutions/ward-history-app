<script setup lang="ts">
// "Mesa 5th Ward, Mesa Arizona Stake: is this right?" (README "Threats": a fake link could point to someone
// else's script, so the member confirms the ward by name before sending anything to it.)
import { computed, onMounted, ref } from 'vue';
import { refreshInfo, type InfoResult } from '../ward/wardInfo';
import type { WardRecord } from '../ward/wards';

const props = defineProps<{ ward: WardRecord }>();
const emit = defineEmits<{ yes: []; no: [] }>();

const loading = ref(false);
const result = ref<InfoResult | null>(null);

async function load() {
  loading.value = true;
  result.value = await refreshInfo(props.ward.id);
  loading.value = false;
}
onMounted(() => {
  if (!props.ward.info) void load();
});

const info = computed(() => props.ward.info);
</script>

<template>
  <main class="page">
    <div v-if="info" class="card">
      <img v-if="info.logo" class="ward-logo" :src="info.logo" alt="" />
      <p class="muted center">Is this your ward?</p>
      <p class="big-name">{{ info.wardName || 'Unnamed ward' }}</p>
      <p v-if="info.stakeName" class="center">{{ info.stakeName }}</p>
      <p class="muted small center">Photos you share go to this ward's own Google Drive.</p>
      <button class="btn" type="button" @click="emit('yes')">Yes, this is my ward</button>
      <button class="btn secondary" type="button" @click="emit('no')">No</button>
    </div>

    <div v-else class="card">
      <h2>Checking the ward link…</h2>
      <p v-if="loading" class="muted">Contacting the ward.</p>
      <template v-else-if="result === 'offline'">
        <p>No connection. The ward's details are needed once, the first time.</p>
        <button class="btn" type="button" @click="load">Try again</button>
      </template>
      <template v-else-if="result === 'bad-link'">
        <p class="error">This link doesn't lead to a ward.</p>
        <p>Ask your ward clerk for the link again. If you are the clerk: check the web app is deployed with
          <b>Who has access: Anyone</b>.</p>
        <button class="btn secondary" type="button" @click="load">Try again</button>
        <button class="btn danger" type="button" @click="emit('no')">Forget this link</button>
      </template>
    </div>
  </main>
</template>
