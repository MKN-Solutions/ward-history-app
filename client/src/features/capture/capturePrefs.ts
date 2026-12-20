// The capture form remembers its activity, date and sharing choice for the rest of the day, per ward:
// members usually take several photos at one activity. Next day it starts fresh with today's date.
import type { Consent } from '../../api/contracts';

export interface CapturePrefs {
  activity: string;
  date: string;
  consent: Consent;
}

/** Today as YYYY-MM-DD in the phone's own time zone (not UTC: an evening activity is still today). */
export function localToday(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const key = (ward: string) => `wh.capture.${ward}`;

export function loadPrefs(ward: string, activityTypes: string[], today = localToday()): CapturePrefs {
  const fresh: CapturePrefs = { activity: '', date: today, consent: 'historyOnly' };
  try {
    const saved = JSON.parse(localStorage.getItem(key(ward)) || 'null') as (CapturePrefs & { savedOn?: string }) | null;
    if (!saved || saved.savedOn !== today) return fresh;
    return {
      activity: activityTypes.includes(saved.activity) ? saved.activity : '',
      date: /^\d{4}-\d{2}-\d{2}$/.test(saved.date) ? saved.date : today,
      consent: saved.consent === 'social' ? 'social' : 'historyOnly',
    };
  } catch {
    return fresh;
  }
}

/** Done: forget today's choices, so the next submission starts fresh. */
export function clearPrefs(ward: string): void {
  try {
    localStorage.removeItem(key(ward));
  } catch {
    /* ignore */
  }
}

export function savePrefs(ward: string, prefs: CapturePrefs, today = localToday()): void {
  try {
    localStorage.setItem(key(ward), JSON.stringify({ ...prefs, savedOn: today }));
  } catch {
    /* not worth failing a capture over */
  }
}
