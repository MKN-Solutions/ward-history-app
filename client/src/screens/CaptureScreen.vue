<script setup lang="ts">
// The main screen: describe the activity once, then take or pick photos. Each photo is saved on the phone
// at once and uploads in the background; nothing here waits for the network.
import { computed, ref, watch } from 'vue';
import { addPhotos } from '../features/capture/addPhotos';
import { loadPrefs, localToday, savePrefs, type CapturePrefs } from '../features/capture/capturePrefs';
import { useCounts, useQueue } from '../features/queue/queueInstance';
import UploadList from '../features/queue/UploadList.vue';
import { LOW_STORAGE_MB, refreshStorage, storage } from '../shared/device/storage';
import type { WardRecord } from '../ward/wards';

const props = defineProps<{ ward: WardRecord }>();

const queue = useQueue();
const counts = useCounts(() => props.ward.id);
const activityTypes = computed(() => props.ward.info?.activityTypes ?? []);

const prefs = ref<CapturePrefs>(loadPrefs(props.ward.id, activityTypes.value));
const notes = ref('');
const busy = ref(false);
const progress = ref('');
const message = ref('');
const cameraInput = ref<HTMLInputElement | null>(null);
const pickInput = ref<HTMLInputElement | null>(null);

watch(prefs, (p) => savePrefs(props.ward.id, p), { deep: true });
watch(
  () => props.ward.id,
  (id) => {
    prefs.value = loadPrefs(id, activityTypes.value);
    notes.value = '';
  },
);

const ready = computed(() => !!prefs.value.activity && !!prefs.value.date && !busy.value);
const today = localToday();

async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = ''; // the same photo can be picked again
  if (!files.length) return;
  busy.value = true;
  message.value = '';
  const r = await addPhotos(queue, props.ward.id, files, prefs.value, notes.value, (done, total) => {
    progress.value = total > 1 ? `Saving ${Math.min(done + 1, total)} of ${total}…` : 'Saving…';
  });
  busy.value = false;
  progress.value = '';
  const saved = r.added === 1 ? '1 photo saved' : `${r.added} photos saved`;
  message.value = r.failed
    ? `${saved}. ${r.failed} could not be read (try a JPEG or PNG).`
    : `${saved}. ${
        props.ward.registration !== 'approved'
          ? 'They will upload once the clerk approves this phone.'
          : navigator.onLine
            ? 'Uploading now.'
            : 'They will upload when you have a connection.'
      }`;
  void refreshStorage();
}

void refreshStorage();
</script>

<template>
  <main class="page">
    <section class="card">
      <label for="cap-activity">Activity</label>
      <select id="cap-activity" v-model="prefs.activity">
        <option value="" disabled>Choose the activity</option>
        <option v-for="a in activityTypes" :key="a" :value="a">{{ a }}</option>
      </select>

      <label for="cap-date">Date of the activity</label>
      <input id="cap-date" v-model="prefs.date" type="date" :max="today" />

      <label for="cap-notes">Notes <span class="muted small">(optional)</span></label>
      <textarea
        id="cap-notes"
        v-model="notes"
        maxlength="2000"
        placeholder="What happened, who organized it, anything worth remembering for the ward history"
      />

      <label>Sharing</label>
      <label class="choice">
        <input v-model="prefs.consent" type="radio" value="historyOnly" />
        <span>Ward history only</span>
      </label>
      <label class="choice">
        <input v-model="prefs.consent" type="radio" value="social" />
        <span>OK for ward social media too</span>
      </label>
      <p class="note">Follow Church guidance on photos of children and youth: choose <b>Ward history only</b> if
        their faces can be seen.</p>

      <div class="grid2">
        <button class="btn" type="button" :disabled="!ready" @click="cameraInput?.click()">Take photo</button>
        <button class="btn secondary" type="button" :disabled="!ready" @click="pickInput?.click()">Choose photos</button>
      </div>
      <p v-if="!prefs.activity" class="muted small center">Choose the activity first.</p>
      <input
        ref="cameraInput"
        class="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        tabindex="-1"
        aria-hidden="true"
        @change="onFiles"
      />
      <input
        ref="pickInput"
        class="visually-hidden"
        type="file"
        accept="image/*"
        multiple
        tabindex="-1"
        aria-hidden="true"
        @change="onFiles"
      />
      <p v-if="progress" class="tone-info small center">{{ progress }}</p>
      <p v-if="message" class="tone-ok small center">{{ message }}</p>
    </section>

    <p class="summary small muted center">
      <span v-if="counts.waiting">{{ counts.waiting }} waiting to upload · </span>
      <span v-if="counts.rejected" class="tone-bad">{{ counts.rejected }} not accepted · </span>
      {{ counts.done }} uploaded this week
    </p>
    <p v-if="storage.known && storage.freeMB < LOW_STORAGE_MB" class="note">
      This phone is nearly full ({{ storage.freeMB }} MB free). Photos may not save until there's more room.
    </p>

    <UploadList :queue="queue" :ward="ward.id" />
  </main>
</template>
