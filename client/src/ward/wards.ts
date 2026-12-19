/**
 * The wards this device knows about, with each ward's own device token,
 * registration state and cached info. Kept in localStorage (small, read at
 * start before anything else).
 *
 * The ward pointer is the Apps Script deployment ID from the link's ?w=. It is
 * not a secret: it only lets someone *request* access. The token is: it is
 * only ever sent in a POST body to that ward's script, never in a URL.
 */
import { reactive } from 'vue';
import type { WardInfo } from '../api/contracts';

export type Registration = 'new' | 'pending' | 'approved' | 'blocked';

export interface WardRecord {
  id: string;
  token: string;
  /** The member said "yes, this is my ward" on the confirm screen. */
  confirmed: boolean;
  /** The name the member registered with. */
  name: string;
  registration: Registration;
  info: WardInfo | null;
  /** When `info` was last fetched (ms). */
  infoAt: number;
}

const KEY_WARDS = 'wh.wards';
const KEY_ACTIVE = 'wh.activeWard';
const ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

export function isWardId(v: unknown): v is string {
  return typeof v === 'string' && ID_RE.test(v);
}

/** Dev only: VITE_WARD_ENDPOINT points at tools/fake-ward.mjs. Never in a production build. */
const DEV_ENDPOINT = import.meta.env.DEV ? (import.meta.env.VITE_WARD_ENDPOINT as string | undefined) || '' : '';

export function endpoint(id: string): string {
  return `${DEV_ENDPOINT || 'https://script.google.com'}/macros/s/${id}/exec`;
}

function newToken(): string {
  return crypto.randomUUID();
}

function load(): WardRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_WARDS) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((w) => w && isWardId(w.id) && typeof w.token === 'string');
  } catch {
    return [];
  }
}

export const wardState = reactive({
  wards: load(),
  activeId: localStorage.getItem(KEY_ACTIVE) || '',
});

function save(): void {
  localStorage.setItem(KEY_WARDS, JSON.stringify(wardState.wards));
  if (wardState.activeId) localStorage.setItem(KEY_ACTIVE, wardState.activeId);
  else localStorage.removeItem(KEY_ACTIVE);
}

export function activeWard(): WardRecord | null {
  return wardState.wards.find((w) => w.id === wardState.activeId) || null;
}

export function wardById(id: string): WardRecord | null {
  return wardState.wards.find((w) => w.id === id) || null;
}

/** Adds a ward (if new) and makes it the active one. */
export function addWard(id: string): WardRecord {
  let w = wardById(id);
  if (!w) {
    w = { id, token: newToken(), confirmed: false, name: '', registration: 'new', info: null, infoAt: 0 };
    wardState.wards.push(w);
  }
  wardState.activeId = id;
  save();
  return wardById(id)!;
}

/**
 * Reads ?w= from the address. The query string (not #) is used because it
 * survives Add to Home Screen when the manifest has no start_url. The address
 * is left as it is for the same reason.
 */
export function importWardFromUrl(search: string = location.search): string | null {
  const id = new URLSearchParams(search).get('w');
  if (!isWardId(id)) return null;
  addWard(id);
  return id;
}

export function updateWard(id: string, patch: Partial<Omit<WardRecord, 'id' | 'token'>>): void {
  const w = wardById(id);
  if (!w) return;
  Object.assign(w, patch);
  save();
}

export function setActiveWard(id: string): void {
  if (!wardById(id)) return;
  wardState.activeId = id;
  save();
}

/** Forgets a ward on this device (its uploads already sent stay in its Drive). */
export function removeWard(id: string): void {
  wardState.wards = wardState.wards.filter((w) => w.id !== id);
  if (wardState.activeId === id) wardState.activeId = wardState.wards[0]?.id || '';
  save();
}

/** The member's own ward link, for sharing with someone else. */
export function wardLink(id: string): string {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('w', id);
  return u.toString();
}
