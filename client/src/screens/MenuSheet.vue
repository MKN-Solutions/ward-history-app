<script setup lang="ts">
// Side menu: switch ward (stake and youth leaders may have several), share the ward link, app version and
// updates, storage, and the on-device diagnostics log.
import { computed, ref } from 'vue';
import { isBusy } from '../shared/activity';
import { clearDiagnostics, diagText } from '../shared/diagnostics';
import { storage } from '../shared/device/storage';
import {
  applyUpdate,
  builtLabel,
  checkForUpdate,
  updateApplying,
  updateDownloading,
  updateWaiting,
  versionLabel,
  versionNumber,
  type UpdateCheck,
} from '../shared/pwa/updates';
import { removeWard, setActiveWard, wardLink, wardState, type WardRecord } from '../ward/wards';
import { useQueue } from '../features/queue/queueInstance';

const props = defineProps<{ ward: WardRecord }>();
const emit = defineEmits<{ close: [] }>();

const version = __APP_VERSION__;
const checking = ref(false);
const check = ref<UpdateCheck | null>(null);

/** What the last "Check for updates" found, in words ('' before any check, and once a new version is ready) */
const checkMessage = computed(() => {
  const c = check.value;
  if (!c || updateWaiting.value) return '';
  if (c.state === 'current') return 'You have the latest version.';
  if (c.state === 'available') {
    return updateDownloading.value
      ? `Version ${versionNumber(c.latest)} is downloading…`
      : `Version ${versionNumber(c.latest)} is on its way. If Update doesn't appear, close the app and open it again.`;
  }
  if (c.state === 'offline') return "No signal, so the app can't check right now.";
  return "Couldn't check just now. Try again later.";
});

async function checkUpdates() {
  if (checking.value) return;
  checking.value = true;
  try {
    check.value = await checkForUpdate();
  } finally {
    checking.value = false;
  }
}
const queue = useQueue();
const showDiag = ref(false);
const shared = ref('');

const others = computed(() => wardState.wards.filter((w) => w.id !== props.ward.id));
const unsent = computed(() => queue.state.items.filter((i) => i.ward === props.ward.id && i.state !== 'done').length);

function wardTitle(w: WardRecord): string {
  return w.info?.wardName || 'Ward (not confirmed)';
}

function switchTo(id: string) {
  setActiveWard(id);
  emit('close');
}

async function share() {
  const link = wardLink(props.ward.id);
  const title = props.ward.info?.wardName ? `${props.ward.info.wardName} history photos` : 'Ward History';
  try {
    if (navigator.share) {
      await navigator.share({ title, text: 'Share photos from ward activities:', url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    shared.value = 'Link copied.';
  } catch {
    /* the member closed the share sheet */
  }
}

function forget() {
  const warn = unsent.value
    ? `${unsent.value} photo(s) for this ward have not been uploaded and will be deleted. Forget this ward anyway?`
    : 'Forget this ward on this phone? You can open its link again later and sign up again.';
  if (!confirm(warn)) return;
  for (const it of queue.state.items.filter((i) => i.ward === props.ward.id)) void queue.remove(it.id);
  removeWard(props.ward.id);
  emit('close');
}

async function copyDiag() {
  try {
    await navigator.clipboard.writeText(`Ward History ${version}\n${navigator.userAgent}\n\n${diagText()}`);
  } catch {
    /* clipboard not allowed */
  }
}
</script>

<template>
  <div class="sheet-backdrop" @click.self="emit('close')">
    <aside class="sheet" aria-label="Menu">
      <div class="head">
        <h2>Menu</h2>
        <button class="btn link" type="button" @click="emit('close')">Close</button>
      </div>

      <div v-if="updateWaiting" class="banner">
        <span class="grow">A new version is ready.</span>
        <button class="btn" type="button" :disabled="isBusy || updateApplying" @click="applyUpdate">
          {{ updateApplying ? 'Updating…' : 'Update' }}
        </button>
      </div>

      <section class="card">
        <h3>{{ wardTitle(ward) }}</h3>
        <p v-if="ward.info?.stakeName" class="muted small">{{ ward.info.stakeName }}</p>
        <p class="small">Signed up as <b>{{ ward.name || '—' }}</b></p>
        <button class="btn secondary" type="button" @click="share">Share the ward link</button>
        <p v-if="shared" class="small tone-ok">{{ shared }}</p>
        <p class="muted small">
          {{
            ward.info?.approveNewPhones
              ? 'Anyone with the link can join; the clerk can block a phone at any time.'
              : 'Anyone with the link can ask to join; the clerk approves each phone.'
          }}
        </p>
      </section>

      <section v-if="others.length" class="card">
        <h3>Other wards</h3>
        <button v-for="w in others" :key="w.id" class="btn secondary" type="button" @click="switchTo(w.id)">
          {{ wardTitle(w) }}
        </button>
      </section>

      <section class="card">
        <h3>This phone</h3>
        <p class="small">Version {{ versionLabel }} <span class="muted">· built {{ builtLabel }}</span></p>
        <button
          v-if="!updateWaiting"
          class="btn secondary"
          type="button"
          :disabled="checking || updateDownloading"
          @click="checkUpdates"
        >
          {{ checking ? 'Checking…' : updateDownloading ? 'Downloading…' : 'Check for updates' }}
        </button>
        <p v-if="checkMessage" class="small">{{ checkMessage }}</p>
        <p v-if="storage.known" class="small">{{ storage.usedMB }} MB used · {{ storage.freeMB }} MB free</p>
        <button class="btn secondary" type="button" @click="showDiag = !showDiag">
          {{ showDiag ? 'Hide diagnostics' : 'Diagnostics' }}
        </button>
        <template v-if="showDiag">
          <pre class="diag">{{ diagText() || 'Nothing logged yet.' }}</pre>
          <div class="grid2">
            <button class="btn secondary" type="button" @click="copyDiag">Copy</button>
            <button class="btn secondary" type="button" @click="clearDiagnostics">Clear</button>
          </div>
        </template>
        <button class="btn danger" type="button" @click="forget">Forget this ward</button>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.head h2 { margin: 0; }
</style>
