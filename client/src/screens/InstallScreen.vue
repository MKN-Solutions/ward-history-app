<script setup lang="ts">
// Install gate (README "Install gating"): the app is used from the home screen. In a browser tab this
// screen explains how to install it. Android gets the one-tap prompt when the browser offers it; iPhone
// has no install API, so the steps point at Safari's Share button. In-app browsers (Facebook, Instagram)
// can't install at all.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { isAndroid, isAppleMobile, isDesktop, isInAppBrowser } from '../shared/device/installed';
import { diag } from '../shared/diagnostics';

const emit = defineEmits<{ continueInBrowser: [] }>();
defineProps<{ wardName: string }>();

const ua = navigator.userAgent;
const ios = isAppleMobile(ua, navigator.maxTouchPoints);
const android = isAndroid(ua);
const inApp = isInAppBrowser(ua);
const desktop = isDesktop(ua, navigator.maxTouchPoints);
const notSafari = ios && /CriOS|FxiOS|EdgiOS/.test(ua);

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const deferred = ref<InstallPrompt | null>(null);
const copied = ref(false);
const installed = ref(false);

function onPrompt(e: Event) {
  e.preventDefault();
  deferred.value = e as InstallPrompt;
}
function onInstalled() {
  installed.value = true;
  diag('install: app installed');
}
onMounted(() => {
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
});
onBeforeUnmount(() => {
  window.removeEventListener('beforeinstallprompt', onPrompt);
  window.removeEventListener('appinstalled', onInstalled);
});

async function install() {
  const p = deferred.value;
  if (!p) return;
  await p.prompt();
  const choice = await p.userChoice;
  diag(`install: prompt ${choice.outcome}`);
  deferred.value = null;
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}

const iconUrl = `${import.meta.env.BASE_URL}icons/icon-192.png`;
const mode = computed(() => (inApp ? 'inApp' : ios ? 'ios' : android ? 'android' : desktop ? 'desktop' : 'other'));
</script>

<template>
  <main class="page">
    <div class="card center">
      <img :src="iconUrl" alt="" width="72" height="72" />
      <h2>Install Ward History</h2>
      <p v-if="wardName">
        to share photos with <b>{{ wardName }}</b>.
      </p>
      <p class="muted small">The app works from your home screen, like any other app. It takes a few seconds.</p>
    </div>

    <div v-if="installed" class="card">
      <p><b>Installed.</b> Close this browser tab and open <b>Ward History</b> from your home screen.</p>
    </div>

    <div v-else-if="mode === 'inApp'" class="card">
      <h3>Open this link in your browser first</h3>
      <p>This page opened inside another app, which can't install apps.</p>
      <ol class="steps">
        <li>Tap the <b>⋯</b> or <b>⋮</b> menu at the top or bottom of this screen.</li>
        <li>Choose <b>Open in Safari</b> (iPhone) or <b>Open in Chrome</b> (Android).</li>
      </ol>
      <button class="btn secondary" type="button" @click="copyLink">{{ copied ? 'Link copied' : 'Copy the link instead' }}</button>
      <p class="muted small">Then paste it into Safari or Chrome.</p>
    </div>

    <div v-else-if="mode === 'ios'" class="card">
      <h3>On iPhone or iPad</h3>
      <p v-if="notSafari" class="note">For the best results, open this link in <b>Safari</b>.</p>
      <ol class="steps">
        <li>Tap the <b>Share</b> button <span aria-hidden="true">(the square with an arrow ⬆︎)</span> in Safari's toolbar.</li>
        <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
        <li>Tap <b>Add</b>, then open <b>Ward History</b> from your home screen.</li>
      </ol>
    </div>

    <div v-else-if="mode === 'android'" class="card">
      <h3>On Android</h3>
      <button v-if="deferred" class="btn" type="button" @click="install">Install the app</button>
      <template v-else>
        <ol class="steps">
          <li>Tap the browser's <b>⋮</b> menu (top right).</li>
          <li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li>
          <li>Open <b>Ward History</b> from your home screen.</li>
        </ol>
      </template>
    </div>

    <div v-else class="card">
      <h3>On a computer</h3>
      <p>Ward History is made for phones. Open this link on your phone to install it.</p>
      <button v-if="deferred" class="btn secondary" type="button" @click="install">Install on this computer</button>
      <button class="btn secondary" type="button" @click="copyLink">{{ copied ? 'Link copied' : 'Copy the link' }}</button>
    </div>

    <p class="center">
      <button class="btn link small" type="button" @click="emit('continueInBrowser')">Continue in the browser</button>
    </p>
    <p v-if="mode !== 'desktop'" class="muted small center">
      If you continue here and install the app later, the clerk will need to approve the app again.
    </p>
  </main>
</template>
