// How phones get new versions. Call useAppUpdates() once, from App.vue.
//
// Lessons already paid for in earlier apps, all kept here:
// - Look for a new version when the app opens, every time it comes back to the front, when the signal comes back,
//   and hourly. An iPhone app brought back from the background is not loaded again, so looking only at load means
//   it never notices.
// - Watch the service worker registration itself. vite-plugin-pwa's helper only hears about the first new version a
//   page sees, and its "ready" stays true for an older version while a newer one is still downloading (Update then
//   switched to the older one, which found the newer one and asked again). Here "ready" means the newest version is
//   downloaded and nothing newer is on its way, and Update tells exactly that one to take over, then reloads.
// - A waiting worker is always a new version (the first install never waits). Do NOT also require a controller: the
//   first run after installing to the home screen isn't controlled yet, so a version found then was never offered.
// - iPhone can miss the "installed" event, leaving "downloading" on screen with the version already down, so while
//   one downloads it also looks every second (up to 3 minutes).
// - Reload when the new worker takes over, or after 4 seconds anyway (no controller to change on a first run).
// - Switch only at a safe moment, never mid-upload or while photos are being added (isBusy):
//   - a version ready within 15 seconds of opening or coming back is switched to at once, before anyone is busy;
//   - otherwise the Update bar offers it, and it switches by itself the next time the app goes out of sight
//     (or, if something was busy then, as soon as that finishes while it's still out of sight).
import { registerSW } from 'virtual:pwa-register';
import { computed, ref, watch, type Ref } from 'vue';
import { isBusy } from '../activity';
import { diag } from '../diagnostics';

/** This build's version: "0.1.12+20261219.1921Z" (number, then the build time in UTC) */
export const appVersion = __APP_VERSION__;

/** "Dec 19, 2026, 1:21 PM MST" from a version: when it was built, in the phone's own time zone */
export function versionText(version: string): string {
  const m = /\+(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(Z?)$/.exec(version);
  if (!m) return version;
  const [, y, mo, d, h, mi, utc] = m;
  const n = [Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)] as const;
  const date = utc ? new Date(Date.UTC(...n)) : new Date(...n);
  const day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: utc ? 'short' : undefined });
  return `${day}, ${time}`;
}

/** The version number people see, "0.1.12" */
export function versionNumber(version: string): string {
  return version.split('+')[0] ?? version;
}

export const versionLabel = versionNumber(appVersion);
/** When this build was made: tells two builds of one number apart */
export const builtLabel = versionText(appVersion);

const HOURLY = 60 * 60 * 1000;
/** A new version ready this soon after the app opens or comes back is switched to at once */
const FRESH_MS = 15_000;
/** If the page isn't taken over this long after Update (first run after installing), it reloads anyway */
const RELOAD_FALLBACK_MS = 4000;

let registration: ServiceWorkerRegistration | undefined;
let freshSince = Date.now();
let started = false;
/** A new version has finished downloading (a worker waiting to take over this page) */
const hasWaiting = ref(false);
/** A new version is downloading (a newer one than any waiting) */
const downloading = ref(false);
/** Update was tapped (or the app switched by itself) and the reload is under way */
export const updateApplying = ref(false);

/** The newest version is downloaded and waiting to switch to (nothing newer still downloading). */
export const updateWaiting: Readonly<Ref<boolean>> = computed(() => hasWaiting.value && !downloading.value);
/** A new version is on its way down (the menu says so instead of offering Update). */
export const updateDownloading: Readonly<Ref<boolean>> = downloading;

function sync(): void {
  const reg = registration;
  hasWaiting.value = !!reg?.waiting;
  downloading.value = !!reg?.installing;
  if (updateWaiting.value && Date.now() - freshSince < FRESH_MS && !isBusy.value) void applyUpdate();
}

let polling = 0;
function pollWhileDownloading(): void {
  if (polling) return;
  let tries = 0;
  polling = window.setInterval(() => {
    sync();
    tries++;
    if (updateWaiting.value || (!downloading.value && tries > 5) || tries > 180) {
      window.clearInterval(polling);
      polling = 0;
    }
  }, 1000);
}

function watchRegistration(reg: ServiceWorkerRegistration): void {
  registration = reg;
  const follow = (sw: ServiceWorker | null) => sw?.addEventListener('statechange', sync);
  reg.addEventListener('updatefound', () => {
    follow(reg.installing);
    sync();
    pollWhileDownloading();
  });
  follow(reg.installing);
  follow(reg.waiting);
  sync();
  if (downloading.value) pollWhileDownloading();
}

function check(): void {
  if (registration && navigator.onLine) registration.update().catch(() => undefined);
}

let reloading = false;
function reloadOnce(): void {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

/** Switch to the waiting version now (reloads). Callers check isBusy first. */
export async function applyUpdate(): Promise<void> {
  const sw = registration?.waiting;
  if (!sw || reloading || updateApplying.value) return;
  updateApplying.value = true;
  diag('update: switching to the new version', true);
  navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true });
  sw.postMessage({ type: 'SKIP_WAITING' });
  window.setTimeout(reloadOnce, RELOAD_FALLBACK_MS);
}

export type UpdateCheck = { state: 'current' | 'available' | 'offline' | 'error'; latest: string };

/**
 * The menu's "Check for updates": what the server has right now (version.json, never cached), and the service worker
 * is asked to fetch it. 'available' means it's downloading; updateWaiting turns true once it's ready.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!navigator.onLine) return { state: 'offline', latest: '' };
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' });
    const latest = res.ok ? String(((await res.json()) as { version?: unknown }).version ?? '') : '';
    await registration?.update().catch(() => undefined);
    sync();
    pollWhileDownloading();
    if (!latest) return { state: 'error', latest };
    return { state: latest === appVersion ? 'current' : 'available', latest };
  } catch {
    return { state: 'offline', latest: '' };
  }
}

export interface AppUpdates {
  /** The newest version is downloaded and waiting. */
  needRefresh: Readonly<Ref<boolean>>;
  /** Switch to the new version now (reloads the page). */
  apply: () => Promise<void>;
}

export function useAppUpdates(): AppUpdates {
  if (!started && 'serviceWorker' in navigator) {
    started = true;
    registerSW({
      immediate: true,
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        watchRegistration(reg);
        window.setInterval(check, HOURLY);
      },
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        // Back to the front counts as opening: look now, and switch at once if one is ready soon
        freshSince = Date.now();
        sync();
        check();
      } else if (updateWaiting.value && !isBusy.value) {
        // Going out of sight is a safe moment too (nothing on screen to interrupt)
        void applyUpdate();
      }
    });
    window.addEventListener('online', check);
    // Busy when it went out of sight: switch once the upload or photo add finishes, if still out of sight
    watch(isBusy, (busy) => {
      if (!busy && updateWaiting.value && document.visibilityState === 'hidden') void applyUpdate();
    });
    // Reported once, so Diagnostics shows when a phone picked up a new version.
    watch(updateWaiting, (ready) => ready && diag('update: new version downloaded'));
  }
  return { needRefresh: updateWaiting, apply: applyUpdate };
}
