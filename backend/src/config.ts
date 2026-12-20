/**
 * Template-wide constants. Maintainers set APP_URL once, before sharing the
 * template; every ward copy inherits it.
 */

/** Where the PWA is hosted (GitHub Pages). Ward links are built from it. */
export const APP_URL = 'https://mkn-solutions.github.io/ward-history-app/';

/** Bumped when the backend changes in a way the client may care about. */
export const BACKEND_VERSION = '0.1.0';

export const ROOT_FOLDER_NAME = 'Ward History';
export const INBOX_FOLDER_NAME = '_Inbox';

export const TAB_USERS = 'Users';
export const TAB_SETTINGS = 'Settings';
export const TAB_LOG = 'Log';

export const USERS_HEADER = ['Name', 'Device', 'Token', 'Status', 'First seen', 'Last seen', 'Uploads'];
export const SETTINGS_HEADER = ['Key', 'Value'];
export const LOG_HEADER = [
  'Timestamp',
  'Item ID',
  'Date',
  'Activity',
  'Notes',
  'Submitter',
  'Token',
  'File type',
  'File URL',
  'Consent',
];

/** Users-tab columns, 1-based (for getRange). */
export const U = { name: 1, device: 2, token: 3, status: 4, firstSeen: 5, lastSeen: 6, uploads: 7 };
/** Log-tab columns, 1-based. */
export const L = { itemId: 2 };

/** Settings written by Setup when the key is missing. */
export const DEFAULT_SETTINGS: Array<[string, string]> = [
  ['wardName', ''],
  ['stakeName', ''],
  ['unitNumber', ''],
  ['color', '#1f5f8b'],
  ['logoFileId', ''],
  [
    'activityTypes',
    'Sacrament Meeting, Ward Activity, Baptism, Youth Activity, Primary Activity, Relief Society, Elders Quorum, Service Project, Missionary Farewell/Homecoming, Other',
  ],
  ['version', '1'],
  ['maxPhotoMB', '8'],
  ['maxVideoMB', '100'],
  ['rateLimitPer10Min', '30'],
  ['approveNewPhones', 'yes'],
];
