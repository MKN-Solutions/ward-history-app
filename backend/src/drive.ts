/**
 * Drive layout:
 *   Ward History/
 *     _Inbox/
 *     2026/
 *       2026-12-07 Christmas Party/
 *         2026-12-07_ChristmasParty_001.jpg
 *         notes.md
 * Folder IDs are kept in Script Properties so lookups stay cheap. Callers hold
 * the script lock around getOrCreate* and nextSeq.
 */
import { INBOX_FOLDER_NAME, ROOT_FOLDER_NAME } from './config';
import { activityFolderName } from './pure';

const props = () => PropertiesService.getScriptProperties();

function folderById(id: string | null): GoogleAppsScript.Drive.Folder | null {
  if (!id) return null;
  try {
    const f = DriveApp.getFolderById(id);
    return f.isTrashed() ? null : f;
  } catch (e) {
    return null;
  }
}

function childFolder(parent: GoogleAppsScript.Drive.Folder, name: string): GoogleAppsScript.Drive.Folder {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

export function rootFolder(): GoogleAppsScript.Drive.Folder {
  let root = folderById(props().getProperty('ROOT_ID'));
  if (!root) {
    root = childFolder(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
    props().setProperty('ROOT_ID', root.getId());
  }
  return root;
}

export function inboxFolder(): GoogleAppsScript.Drive.Folder {
  let inbox = folderById(props().getProperty('INBOX_ID'));
  if (!inbox) {
    inbox = childFolder(rootFolder(), INBOX_FOLDER_NAME);
    props().setProperty('INBOX_ID', inbox.getId());
  }
  return inbox;
}

function yearFolder(year: string): GoogleAppsScript.Drive.Folder {
  const key = 'YEAR_' + year;
  let f = folderById(props().getProperty(key));
  if (!f) {
    f = childFolder(rootFolder(), year);
    props().setProperty(key, f.getId());
  }
  return f;
}

export function getOrCreateActivityFolder(date: string, activity: string): GoogleAppsScript.Drive.Folder {
  return childFolder(yearFolder(date.slice(0, 4)), activityFolderName(date, activity));
}

/**
 * Next file number in a folder. Counted once from Drive, then kept in the
 * script cache, so two uploads in a row never pick the same number.
 */
export function nextSeq(folder: GoogleAppsScript.Drive.Folder): number {
  const cache = CacheService.getScriptCache();
  const key = 'seq:' + folder.getId();
  let n = Number(cache.get(key) || '0');
  if (!n) {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const m = /_(\d{3,})\.[a-z0-9]+$/i.exec(files.next().getName());
      if (m) n = Math.max(n, Number(m[1]));
    }
  }
  n += 1;
  cache.put(key, String(n), 21600);
  return n;
}

/** Appends one entry to the folder's notes.md (caller holds the lock). */
export function appendNotes(folder: GoogleAppsScript.Drive.Folder, line: string): void {
  const it = folder.getFilesByName('notes.md');
  if (it.hasNext()) {
    const f = it.next();
    f.setContent(f.getBlob().getDataAsString() + line);
  } else {
    folder.createFile('notes.md', line, 'text/markdown');
  }
}

/** Ward logo as a data: URL for `info` (the client's CSP allows data: images). */
export function logoDataUrl(fileId: string): string {
  if (!fileId) return '';
  const cache = CacheService.getScriptCache();
  const key = 'logo:' + fileId;
  const hit = cache.get(key);
  if (hit !== null) return hit;
  let url = '';
  try {
    const blob = DriveApp.getFileById(fileId).getBlob();
    const type = blob.getContentType() || '';
    const bytes = blob.getBytes();
    // CacheService holds 100 KB per entry; a bigger logo is skipped, not fatal.
    if (/^image\/(png|jpeg|webp|gif)$/.test(type) && bytes.length < 70000) {
      url = `data:${type};base64,${Utilities.base64Encode(bytes)}`;
    }
  } catch (e) {
    url = '';
  }
  cache.put(key, url, 21600);
  return url;
}
