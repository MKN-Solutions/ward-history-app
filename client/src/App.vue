<script setup lang="ts">
// Which screen the member sees, in order:
//   no ward link        -> NoWard
//   in a browser tab    -> Install (unless "Continue in the browser")
//   ward not confirmed  -> ConfirmWard
//   not registered      -> Register
//   pending / blocked   -> Waiting (pending members may still take photos: they upload once approved)
//   approved            -> Capture
import { computed, onMounted, ref, watch } from 'vue';
import ConfirmWardScreen from './screens/ConfirmWardScreen.vue';
import CaptureScreen from './screens/CaptureScreen.vue';
import InstallScreen from './screens/InstallScreen.vue';
import MenuSheet from './screens/MenuSheet.vue';
import NoWardScreen from './screens/NoWardScreen.vue';
import RegisterScreen from './screens/RegisterScreen.vue';
import WaitingScreen from './screens/WaitingScreen.vue';
import { useQueue } from './features/queue/queueInstance';
import { isBusy } from './shared/activity';
import { diag } from './shared/diagnostics';
import { isInstalledApp } from './shared/device/installed';
import { updateApplying, useAppUpdates } from './shared/pwa/updates';
import { applyBranding } from './ward/branding';
import { refreshInfo, refreshRegistration } from './ward/wardInfo';
import { activeWard, removeWard, updateWard, wardState } from './ward/wards';

const BROWSER_OK_KEY = 'wh.continueInBrowser';

const ward = computed(() => {
  void wardState.activeId; // track
  void wardState.wards;
  return activeWard();
});
const installed = isInstalledApp();
const browserOk = ref(installed || sessionStorage.getItem(BROWSER_OK_KEY) === '1');
const menuOpen = ref(false);
const captureWhilePending = ref(false);
const { needRefresh, apply } = useAppUpdates();
const queue = useQueue();

const screen = computed(() => {
  const w = ward.value;
  if (!w) return 'noWard';
  if (!browserOk.value) return 'install';
  if (!w.confirmed || !w.info) return 'confirm';
  if (w.registration === 'new') return 'register';
  if (w.registration === 'blocked') return 'waiting';
  if (w.registration === 'pending' && !captureWhilePending.value) return 'waiting';
  return 'capture';
});

watch(screen, (s) => diag(`screen: ${s}`), { immediate: true });
watch(() => ward.value?.info?.color, (c) => applyBranding(c), { immediate: true });
watch(
  () => ward.value?.id,
  () => {
    captureWhilePending.value = false;
    void refreshActive();
  },
);
// Once the clerk approves, anything taken while waiting goes at once.
watch(
  () => ward.value?.registration,
  (now, before) => {
    if (now === 'approved' && before && before !== 'approved' && ward.value) void queue.retryNow({ ward: ward.value.id });
  },
);

/** Background refresh of the active ward: info (cached for offline), and registration if not approved. */
async function refreshActive() {
  const w = ward.value;
  if (!w || !navigator.onLine) return;
  await refreshInfo(w.id);
  if (w.confirmed && w.registration !== 'new') await refreshRegistration(w.id);
}

onMounted(() => {
  void refreshActive();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshActive();
  });
});

function continueInBrowser() {
  sessionStorage.setItem(BROWSER_OK_KEY, '1');
  browserOk.value = true;
  diag('install: continued in the browser');
}

function confirmYes() {
  if (!ward.value) return;
  updateWard(ward.value.id, { confirmed: true });
  diag('ward confirmed');
}

function confirmNo() {
  if (!ward.value) return;
  diag('ward link refused by the member');
  removeWard(ward.value.id);
  alert('Only use the ward link your ward clerk gave you.');
}

const title = computed(() => ward.value?.info?.wardName || 'Ward History');
const subtitle = computed(() => ward.value?.info?.stakeName || '');
</script>

<template>
  <header v-if="ward && screen !== 'install' && screen !== 'noWard'" class="topbar">
    <img v-if="ward.info?.logo" :src="ward.info.logo" alt="" />
    <div class="grow">
      <div class="title">{{ title }}</div>
      <div v-if="subtitle" class="sub">{{ subtitle }}</div>
    </div>
    <button v-if="ward.confirmed" type="button" aria-label="Menu" @click="menuOpen = true">☰</button>
  </header>

  <div v-if="needRefresh && screen === 'capture'" class="page update-wrap">
    <div class="banner">
      <span class="grow">A new version of the app is ready.</span>
      <button class="btn" type="button" :disabled="isBusy || updateApplying" @click="apply">
        {{ updateApplying ? 'Updating…' : 'Update' }}
      </button>
    </div>
  </div>

  <NoWardScreen v-if="screen === 'noWard'" />
  <InstallScreen
    v-else-if="screen === 'install'"
    :ward-name="ward?.info?.wardName ?? ''"
    @continue-in-browser="continueInBrowser"
  />
  <ConfirmWardScreen v-else-if="screen === 'confirm' && ward" :key="ward.id" :ward="ward" @yes="confirmYes" @no="confirmNo" />
  <RegisterScreen v-else-if="screen === 'register' && ward" :key="ward.id" :ward="ward" />
  <WaitingScreen
    v-else-if="screen === 'waiting' && ward"
    :key="ward.id"
    :ward="ward"
    :can-capture="ward.registration === 'pending'"
    @capture="captureWhilePending = true"
  />
  <template v-else-if="screen === 'capture' && ward">
    <div v-if="ward.registration === 'pending'" class="page pending-wrap">
      <div class="banner">
        <span class="grow">Waiting for the clerk to approve this phone. Photos are kept until then.</span>
        <button class="btn" type="button" @click="captureWhilePending = false">Status</button>
      </div>
    </div>
    <CaptureScreen :key="ward.id" :ward="ward" />
  </template>

  <MenuSheet v-if="menuOpen && ward" :ward="ward" @close="menuOpen = false" />
</template>

<style scoped>
.update-wrap,
.pending-wrap { padding-bottom: 0; }
</style>
