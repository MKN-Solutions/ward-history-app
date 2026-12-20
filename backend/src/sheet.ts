/**
 * The bound Sheet: Users (device registry), Settings (key/value), Log (one row
 * per uploaded item). Settings are cached for 10 minutes; an edit to the
 * Settings tab clears the cache (onEdit), so the clerk's changes show at once.
 */
import {
  DEFAULT_SETTINGS,
  LOG_HEADER,
  SETTINGS_HEADER,
  TAB_LOG,
  TAB_SETTINGS,
  TAB_USERS,
  USERS_HEADER,
  U,
  L,
} from './config';

const SETTINGS_CACHE_KEY = 'settings:v1';

export function ss(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  return SpreadsheetApp.getActive();
}

export function tab(name: string): GoogleAppsScript.Spreadsheet.Sheet {
  const sh = ss().getSheetByName(name);
  if (!sh) throw new Error(`Missing tab "${name}". Run Ward App -> Setup.`);
  return sh;
}

function ensureTab(name: string, header: string[]): GoogleAppsScript.Spreadsheet.Sheet {
  let sh = ss().getSheetByName(name);
  if (!sh) sh = ss().insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Creates any missing tab, header, Status dropdown and default setting. */
export function ensureTabs(): void {
  const users = ensureTab(TAB_USERS, USERS_HEADER);
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Pending', 'Approved', 'Blocked'], true)
    .setAllowInvalid(false)
    .build();
  users.getRange(2, U.status, users.getMaxRows() - 1, 1).setDataValidation(rule);
  // Tokens are identifiers, not something the clerk needs to read.
  users.getRange(2, U.token, users.getMaxRows() - 1, 1).setFontColor('#999999');

  const settings = ensureTab(TAB_SETTINGS, SETTINGS_HEADER);
  const have = readSettingsRaw(settings);
  const missing = DEFAULT_SETTINGS.filter(([k]) => !(k in have));
  if (missing.length) {
    settings.getRange(settings.getLastRow() + 1, 1, missing.length, 2).setValues(missing);
  }

  ensureTab(TAB_LOG, LOG_HEADER);
  CacheService.getScriptCache().remove(SETTINGS_CACHE_KEY);
}

/** Settings tab edited: forget the cached copy, so the change shows at once. */
export function forgetSettings(): void {
  CacheService.getScriptCache().remove(SETTINGS_CACHE_KEY);
}

function readSettingsRaw(sh: GoogleAppsScript.Spreadsheet.Sheet): Record<string, string> {
  const out: Record<string, string> = {};
  const last = sh.getLastRow();
  if (last < 2) return out;
  for (const [k, v] of sh.getRange(2, 1, last - 1, 2).getDisplayValues()) {
    const key = String(k).trim();
    if (key) out[key] = String(v).trim();
  }
  return out;
}

export function settings(): Record<string, string> {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(SETTINGS_CACHE_KEY);
  if (hit) return JSON.parse(hit);
  const s = readSettingsRaw(tab(TAB_SETTINGS));
  cache.put(SETTINGS_CACHE_KEY, JSON.stringify(s), 600);
  return s;
}

export function settingNumber(key: string, fallback: number): number {
  const n = Number(settings()[key]);
  return isFinite(n) && n > 0 ? n : fallback;
}

/** Row (1-based) of a device token in Users, or 0. */
export function findUserRow(token: string): { row: number; values: unknown[] } | null {
  const sh = tab(TAB_USERS);
  const last = sh.getLastRow();
  if (last < 2) return null;
  const tokens = sh.getRange(2, U.token, last - 1, 1).getValues();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i][0] === token) {
      const row = i + 2;
      return { row, values: sh.getRange(row, 1, 1, USERS_HEADER.length).getValues()[0] };
    }
  }
  return null;
}

/** True when an item ID is already in the Log (a repeat of a finished upload). */
export function logHasItem(itemId: string): boolean {
  const sh = tab(TAB_LOG);
  const last = sh.getLastRow();
  if (last < 2) return false;
  return sh
    .getRange(2, L.itemId, last - 1, 1)
    .createTextFinder(itemId)
    .matchEntireCell(true)
    .findNext() !== null;
}
