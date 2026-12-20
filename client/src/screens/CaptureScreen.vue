<script setup lang="ts">
// The main screen, in three numbered steps so a first-time member knows what to do:
//   1. What activity? activity and date.
//   2. Tell us about it: notes (required) and sharing.
//   3. Take photos or videos: the Photo / Video slider (tap to capture, slide to switch), or choose from the phone.
// Everything is saved on the phone at once and uploads in the background; nothing here waits for the network.
// "Done – start a new one" finishes this submission: the form clears for the next activity.
import { computed, nextTick, ref, watch } from 'vue';
import { addPhotos } from '../features/capture/addPhotos';
import { addVideo, clock, videoFileInfo, videoProblem } from '../features/capture/addVideo';
import { clearPrefs, loadPrefs, localToday, savePrefs, type CapturePrefs } from '../features/capture/capturePrefs';
import { useCounts, useQueue } from '../features/queue/queueInstance';
import UploadList from '../features/queue/UploadList.vue';
import PhotoBurst from '../shared/capture/PhotoBurst.vue';
import VideoRecorder, { type RecordedVideo } from '../shared/capture/VideoRecorder.vue';
import { LOW_STORAGE_MB, refreshStorage, storage } from '../shared/device/storage';
import CaptureSwitch, { type CaptureMode } from '../shared/ui/CaptureSwitch.vue';
import type { WardRecord } from '../ward/wards';

const props = defineProps<{ ward: WardRecord }>();

const MODE_KEY = 'wh.captureMode';

const queue = useQueue();
const counts = useCounts(() => props.ward.id);
const activityTypes = computed(() => props.ward.info?.activityTypes ?? []);

const prefs = ref<CapturePrefs>(loadPrefs(props.ward.id, activityTypes.value));
const notes = ref('');
const mode = ref<CaptureMode>(localStorage.getItem(MODE_KEY) === 'video' ? 'video' : 'photo');
const busy = ref(false);
const progress = ref('');
const message = ref('');
const problem = ref('');
/** The in-app camera couldn't be used here: use the phone's own camera app instead */
const cameraAppNeeded = ref(false);
const photoAppNeeded = ref(false);
/** What this submission has added so far (queue item IDs) */
const added = ref<string[]>([]);
/** Shown once after Done */
const thanks = ref('');

const cameraInput = ref<HTMLInputElement | null>(null);
const pickInput = ref<HTMLInputElement | null>(null);
const videoAppInput = ref<HTMLInputElement | null>(null);
const recorder = ref<InstanceType<typeof VideoRecorder> | null>(null);
const burst = ref<InstanceType<typeof PhotoBurst> | null>(null);

watch(prefs, (p) => savePrefs(props.ward.id, p), { deep: true });
watch(mode, (m) => {
  localStorage.setItem(MODE_KEY, m);
  problem.value = '';
});
watch(
  () => props.ward.id,
  (id) => {
    prefs.value = loadPrefs(id, activityTypes.value);
    notes.value = '';
    added.value = [];
  },
);

/** What's still missing from steps 1 and 2, in words for the hint ('' when it's all there) */
const missing = computed(() => {
  if (!prefs.value.activity || !prefs.value.date) {
    return notes.value.trim() ? 'Choose the activity and date in step 1 first.' : 'Fill in steps 1 and 2 first.';
  }
  if (!notes.value.trim()) return 'Add a few words in Notes in step 2 first.';
  return '';
});
const ready = computed(() => !missing.value && !busy.value);
const today = localToday();

const addedItems = computed(() => queue.state.items.filter((i) => added.value.includes(i.id)));
const addedText = computed(() => describe(addedItems.value.filter((i) => i.kind !== 'video').length, addedItems.value.filter((i) => i.kind === 'video').length));

function describe(photos: number, videos: number): string {
  const p = photos === 1 ? '1 photo' : `${photos} photos`;
  const v = videos === 1 ? '1 video' : `${videos} videos`;
  if (photos && videos) return `${p} and ${v}`;
  return videos ? v : p;
}

function afterSave(what: string): void {
  message.value = `${what} saved. ${
    props.ward.registration !== 'approved'
      ? 'It will upload once the clerk approves this phone.'
      : navigator.onLine
        ? 'Uploading now. Add more, or tap Done when you’re finished.'
        : 'It will upload when you have a connection. Add more, or tap Done when you’re finished.'
  }`;
  void refreshStorage();
}

function start() {
  message.value = '';
  problem.value = '';
  thanks.value = '';
}

/** The knob was tapped: take a photo, or open the video camera */
function capture(m: CaptureMode) {
  if (!ready.value) return;
  start();
  if (m === 'photo') {
    if (photoAppNeeded.value || !navigator.mediaDevices?.getUserMedia) {
      cameraInput.value?.click();
    } else {
      void burst.value?.open();
    }
  } else if (cameraAppNeeded.value) {
    videoAppInput.value?.click();
  } else {
    void recorder.value?.open();
  }
}

function choose() {
  if (!ready.value) return;
  start();
  pickInput.value?.click();
}

async function onPhotos(files: File[]) {
  busy.value = true;
  const r = await addPhotos(queue, props.ward.id, files, prefs.value, notes.value, (done, total) => {
    progress.value = total > 1 ? `Saving ${Math.min(done + 1, total)} of ${total}…` : 'Saving…';
  });
  busy.value = false;
  progress.value = '';
  added.value.push(...r.ids);
  if (r.added) afterSave(r.added === 1 ? '1 photo' : `${r.added} photos`);
  if (r.failed) problem.value = `${r.failed === 1 ? '1 picture' : `${r.failed} pictures`} couldn't be read. Try a JPEG or PNG.`;
}

async function onVideoFile(file: File) {
  busy.value = true;
  progress.value = 'Checking the video…';
  const info = await videoFileInfo(file);
  const why = videoProblem(file.size, info.seconds);
  if (why) {
    busy.value = false;
    progress.value = '';
    problem.value = why;
    return;
  }
  progress.value = 'Saving…';
  const id = await addVideo(queue, props.ward.id, file, { mime: file.type || 'video/mp4', ...info }, prefs.value, notes.value);
  added.value.push(id);
  busy.value = false;
  progress.value = '';
  afterSave(info.seconds ? `Video (${clock(info.seconds)})` : 'Video');
}

async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = ''; // the same file can be picked again
  if (!files.length) return;
  start();
  const videos = files.filter((f) => f.type.startsWith('video/'));
  const photos = files.filter((f) => !f.type.startsWith('video/'));
  if (photos.length) await onPhotos(photos);
  for (const v of videos) await onVideoFile(v);
}

async function onRecorded(v: RecordedVideo) {
  busy.value = true;
  progress.value = 'Saving…';
  const id = await addVideo(queue, props.ward.id, v.blob, { mime: v.mime, seconds: v.seconds, thumb: v.thumb }, prefs.value, notes.value);
  added.value.push(id);
  busy.value = false;
  progress.value = '';
  afterSave(`Video (${clock(v.seconds)})`);
  if (recorder.value?.stoppedAtLimit) message.value = `Recording stopped at the 2-minute limit. ${message.value}`;
}

async function onBurstDone(photos: File[]) {
  if (photos.length) await onPhotos(photos);
}

function onBurstFailed(why: string) {
  photoAppNeeded.value = true;
  problem.value =
    why === 'denied'
      ? 'The camera is blocked for this app. Tap the photo button again to use your phone’s camera app instead (one photo per tap), or allow the camera for this site in your browser settings.'
      : 'The camera can’t open inside the app on this phone. Tap the photo button again to use your phone’s camera app instead (one photo per tap).';
}

function onRecorderFailed(why: string) {
  cameraAppNeeded.value = true;
  problem.value =
    why === 'denied'
      ? 'The camera is blocked for this app. Tap the video button again to use your phone’s camera app instead (keep it under 2 minutes).'
      : 'This phone can’t record video inside the app. Tap the video button again to use your phone’s camera app instead (keep it under 2 minutes).';
}

/** Done: this submission is finished, the form clears for the next one */
function done() {
  const n = addedItems.value.length;
  thanks.value = n
    ? `Thank you! Your ${n === 1 ? addedText.value.replace('1 ', '') : addedText.value} ${n === 1 ? 'is' : 'are'} on the way to the ward. Keep the app open until ${n === 1 ? 'it shows' : 'they show'} “Uploaded”, or open it again later to finish.`
    : '';
  added.value = [];
  notes.value = '';
  message.value = '';
  problem.value = '';
  clearPrefs(props.ward.id);
  prefs.value = { activity: '', date: localToday(), consent: 'historyOnly' };
  // after the page has shrunk (the Done card goes): back to the top, where the thank-you is
  void nextTick(() => window.scrollTo({ top: 0 }));
}

void refreshStorage();
</script>

<template>
  <main class="page">
    <p v-if="thanks" class="thanks" role="status">{{ thanks }}</p>

    <section class="card">
      <h2 class="step"><span>1</span> What activity?</h2>

      <label for="cap-activity">Activity</label>
      <select id="cap-activity" v-model="prefs.activity">
        <option value="" disabled>Choose the activity</option>
        <option v-for="a in activityTypes" :key="a" :value="a">{{ a }}</option>
      </select>

      <label for="cap-date">Date of the activity</label>
      <input id="cap-date" v-model="prefs.date" type="date" :max="today" />
    </section>

    <section class="card">
      <h2 class="step"><span>2</span> Tell us about it</h2>

      <label for="cap-notes">Notes</label>
      <textarea
        id="cap-notes"
        required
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
      <p class="note">Follow church guidance on photos of children and youth.</p>
    </section>

    <section class="card capture">
      <h2 class="step"><span>3</span> Take photos or videos</h2>

      <p v-if="missing" class="hint">{{ missing }}</p>
      <p v-else class="hint">
        {{ mode === 'photo' ? 'Tap the button to take photos – as many as you like.' : 'Tap the button to record a video (up to 2 minutes).' }}
      </p>

      <CaptureSwitch v-model="mode" :disabled="!ready" @capture="capture" />

      <button class="btn secondary" type="button" :disabled="!ready" @click="choose">
        {{ mode === 'photo' ? 'Choose photos from your phone' : 'Choose a video from your phone' }}
      </button>

      <p v-if="progress" class="tone-info small center" role="status">{{ progress }}</p>
      <p v-if="message" class="tone-ok small center" role="status">{{ message }}</p>
      <p v-if="problem" class="tone-bad small center" role="alert">{{ problem }}</p>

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
        ref="videoAppInput"
        class="visually-hidden"
        type="file"
        accept="video/*"
        capture="environment"
        tabindex="-1"
        aria-hidden="true"
        @change="onFiles"
      />
      <input
        ref="pickInput"
        class="visually-hidden"
        type="file"
        :accept="mode === 'photo' ? 'image/*' : 'video/*'"
        :multiple="mode === 'photo'"
        tabindex="-1"
        aria-hidden="true"
        @change="onFiles"
      />
    </section>

    <section v-if="addedItems.length" class="card">
      <p class="small"><b>Added so far:</b> {{ addedText }} for {{ prefs.activity || 'this activity' }}.</p>
      <div class="strip">
        <div v-for="it in addedItems" :key="it.id" class="mini">
          <img v-if="it.thumb" :src="it.thumb" alt="" />
          <span v-if="it.kind === 'video'">▶</span>
        </div>
      </div>
      <button class="btn done" type="button" :disabled="busy" @click="done">Done – start a new one</button>
      <p class="muted small center">Tap Done when you’ve added everything for this activity.</p>
    </section>

    <p class="summary small muted center">
      <span v-if="counts.waiting">{{ counts.waiting }} waiting to upload · </span>
      <span v-if="counts.rejected" class="tone-bad">{{ counts.rejected }} not accepted · </span>
      {{ counts.done }} uploaded this week
    </p>
    <p v-if="storage.known && storage.freeMB < LOW_STORAGE_MB" class="note">
      This phone is nearly full ({{ storage.freeMB }} MB free). Photos and videos may not save until there's more room.
    </p>

    <UploadList :queue="queue" :ward="ward.id" />

    <PhotoBurst ref="burst" @done="onBurstDone" @failed="onBurstFailed" />
    <VideoRecorder ref="recorder" @recorded="onRecorded" @failed="onRecorderFailed" />
  </main>
</template>

<style scoped>
.step {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 6px;
  font-size: 18px;
}
.step span {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--primary);
  color: var(--primary-text);
  font-size: 15px;
  flex: none;
}
.capture {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
}
.capture .step {
  align-self: flex-start;
}
.hint {
  margin: 0;
  text-align: center;
  font-weight: 600;
}
.thanks {
  background: var(--tint);
  color: var(--tint-text);
  border: 1px solid var(--tint-line);
  border-radius: var(--radius);
  padding: 12px 14px;
  margin: 0 0 12px;
}
.strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0 12px;
}
.mini {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 6px;
  overflow: hidden;
  background: var(--line);
  display: grid;
  place-items: center;
}
.mini img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mini span {
  position: absolute;
  color: #fff;
  font-size: 14px;
  text-shadow: 0 1px 2px #000;
}
.btn.done {
  width: 100%;
  font-size: 17px;
  padding: 14px;
}
</style>
