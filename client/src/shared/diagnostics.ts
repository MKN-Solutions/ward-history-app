// A short, timed log of what the app did on this device (screens, photos, uploads, errors), shown in
// Menu -> Diagnostics so a problem on a member's phone can be read without a computer. Stays on the
// device, keeps the last 300 lines, never holds device tokens or ward IDs in full.
import { reactive } from 'vue';

export interface DiagEntry {
  /** Date.now() when it happened */
  at: number;
  text: string;
}

const KEY = 'wh.diagnostics';
const ALIVE_KEY = 'wh.alive';
const MAX = 300;

function load(): DiagEntry[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(saved) ? (saved as DiagEntry[]).slice(-MAX) : [];
  } catch {
    return [];
  }
}

export const diagnostics = reactive({ entries: load() });

let saveTimer = 0;

function save(): void {
  if (typeof window === 'undefined') return;
  window.clearTimeout(saveTimer);
  try {
    localStorage.setItem(KEY, JSON.stringify(diagnostics.entries));
  } catch {
    /* storage full or unavailable: the list still shows until the app closes */
  }
}

/**
 * Adds a line (saved within a second, and when the app goes to the background). `now`: saved at once, for
 * what comes just before the phone might close the app (out of memory), so the last lines survive.
 */
export function diag(text: string, now = false): void {
  diagnostics.entries.push({ at: Date.now(), text });
  if (diagnostics.entries.length > MAX) diagnostics.entries.splice(0, diagnostics.entries.length - MAX);
  if (typeof window === 'undefined') return;
  window.clearTimeout(saveTimer);
  if (now) save();
  else saveTimer = window.setTimeout(save, 1000);
}

/** Short form of an ID for the log: enough to tell items apart, not enough to reuse. */
export function short(id: string): string {
  return id.slice(0, 8);
}

export function clearDiagnostics(): void {
  diagnostics.entries.splice(0);
  save();
}

/** 14:38:05.123 */
export function diagTime(at: number): string {
  const d = new Date(at);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/** The whole list as text, for Copy. */
export function diagText(): string {
  return diagnostics.entries.map((e) => `${diagTime(e.at)} ${e.text}`).join('\n');
}

/******************************************************************************
 * How the last run ended. A phone short of memory closes the page without a word, so the app notes every
 * 5 s that it's running; a page left properly takes the note away. A note still there at the next start
 * says the phone closed it.
 ******************************************************************************/

function noteAlive(state: 'on' | 'background' | ''): void {
  try {
    if (state) localStorage.setItem(ALIVE_KEY, `${state} ${Date.now()}`);
    else localStorage.removeItem(ALIVE_KEY);
  } catch {
    /* storage unavailable: just not known */
  }
}

/** What the last run's note says, in words; '' = it ended properly, or isn't known */
export function lastEnd(note: string | null): string {
  const [state, at] = (note ?? '').split(' ');
  const when = Number(at);
  if (!when) return '';
  if (state === 'on') return `the phone closed the app while it was ON SCREEN (most likely short of memory); last running ${diagTime(when)}`;
  if (state === 'background') return `the app was closed while in the background; last running ${diagTime(when)}`;
  return '';
}

let started = false;

/** Once, at start: errors, going to the background and back, the connection. */
export function startDiagnostics(version: string): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  let ended = '';
  try {
    ended = lastEnd(localStorage.getItem(ALIVE_KEY));
  } catch {
    /* storage unavailable */
  }
  if (ended) diag(ended, true);
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  diag(`Ward History started, version ${version} (${nav?.type ?? 'unknown'})`);

  window.addEventListener('error', (e) => diag(`error: ${e.message}`));
  window.addEventListener('unhandledrejection', (e) =>
    diag(`error (async): ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`),
  );
  let running = true;
  const note = () => running && noteAlive(document.visibilityState === 'visible' ? 'on' : 'background');
  note();
  window.setInterval(note, 5000);
  window.addEventListener('pagehide', () => {
    running = false;
    noteAlive('');
    diag('page left (closed or loading again)', true);
  });
  window.addEventListener('pageshow', () => {
    running = true;
    note();
  });
  window.addEventListener('online', () => diag('connection: online'));
  window.addEventListener('offline', () => diag('connection: offline'));
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState === 'visible';
    diag(visible ? 'back on screen' : 'in the background');
    note();
    if (!visible) save();
  });
}
