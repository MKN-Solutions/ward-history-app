import { describe, expect, it } from 'vitest';
import {
  activityFolderName,
  base64Size,
  cleanColor,
  cleanText,
  compactName,
  deploymentIdFromUrl,
  parseWebAppUrl,
  settingYes,
  chunkFits,
  nextOffsetFromRange,
  videoMeta,
  VIDEO_CHUNK_BYTES,
  isIsoDate,
  itemFileName,
  looksLikeJpeg,
  parseActivityTypes,
  sheetSafe,
  statusFromCell,
  validateUploadFields,
  wardLink,
} from '../src/pure';

const NOW = new Date('2026-12-18T12:00:00Z');
const ID = '3f9c2a10-1b2c-4d5e-8f90-0a1b2c3d4e5f';
const TOKEN = '11111111-2222-4333-8444-555555555555';

describe('dates', () => {
  it('accepts real dates only', () => {
    expect(isIsoDate('2026-12-07', NOW)).toBe(true);
    expect(isIsoDate('2026-02-30', NOW)).toBe(false);
    expect(isIsoDate('2026-1-07', NOW)).toBe(false);
    expect(isIsoDate('2029-01-01', NOW)).toBe(false);
    expect(isIsoDate(20261207, NOW)).toBe(false);
  });
});

describe('names', () => {
  it('builds sortable file and folder names', () => {
    expect(compactName('Christmas Party!')).toBe('ChristmasParty');
    expect(compactName('***')).toBe('Activity');
    expect(itemFileName('2026-12-07', 'Christmas Party', 2, 'jpg')).toBe('2026-12-07_ChristmasParty_002.jpg');
    expect(activityFolderName('2026-12-07', 'Missionary Farewell/Homecoming')).toBe(
      '2026-12-07 Missionary Farewell Homecoming',
    );
  });
});

describe('text', () => {
  it('cleans and caps', () => {
    expect(cleanText('  hi\u0000 there  ', 60)).toBe('hi there');
    expect(cleanText(5, 60)).toBe('');
    expect(cleanText('abcdef', 3)).toBe('abc');
  });
  it('defuses sheet formulas', () => {
    expect(sheetSafe('=IMPORTXML("x")')).toBe('\'=IMPORTXML("x")');
    expect(sheetSafe('Bro. Smith')).toBe('Bro. Smith');
  });
});

describe('bytes', () => {
  it('detects JPEG, signed or not', () => {
    expect(looksLikeJpeg([0xff, 0xd8, 0xff, 0xe0])).toBe(true);
    expect(looksLikeJpeg([-1, -40, -1, -32])).toBe(true);
    expect(looksLikeJpeg([0x89, 0x50, 0x4e, 0x47])).toBe(false);
  });
  it('sizes base64 without decoding', () => {
    expect(base64Size(btoa('abcd'))).toBe(4);
    expect(base64Size(btoa('abcde'))).toBe(5);
    expect(base64Size('')).toBe(0);
  });
});

describe('settings', () => {
  it('parses activity types and colors', () => {
    expect(parseActivityTypes(' Baptism, Ward Activity ,,baptism ')).toEqual(['Baptism', 'Ward Activity']);
    expect(cleanColor('#AbC')).toBe('#AbC');
    expect(cleanColor('red; background:url(x)')).toBe('#1f5f8b');
  });
  it('maps status cells', () => {
    expect(statusFromCell('Approved')).toBe('ok');
    expect(statusFromCell('Blocked')).toBe('blocked');
    expect(statusFromCell('')).toBe('pending');
  });
});

describe('links', () => {
  it('reads the deployment ID and builds the ward link', () => {
    expect(deploymentIdFromUrl('https://script.google.com/macros/s/AKfy_ab-12/exec')).toBe('AKfy_ab-12');
    expect(deploymentIdFromUrl('https://example.com')).toBeNull();
    expect(wardLink('https://x.github.io/ward-history', 'AKfy')).toBe('https://x.github.io/ward-history/?w=AKfy');
  });

  it('reads the pasted web app URL or deployment ID', () => {
    const id = 'AKfycbzR4Z7Y_SnnSQaEIVFJqcWq4rtoGaTrivlH7dEk8J6bpQCvAyWN8Q-Imsz-XrfmC-gL';
    expect(parseWebAppUrl(`https://script.google.com/macros/s/${id}/exec`)).toBe(id);
    expect(parseWebAppUrl(`  https://script.google.com/a/macros/example.org/s/${id}/exec  `)).toBe(id);
    expect(parseWebAppUrl(id)).toBe(id);
    expect(parseWebAppUrl(`https://script.google.com/macros/s/${id}/dev`)).toBeNull();
    expect(parseWebAppUrl('https://example.com')).toBeNull();
    expect(parseWebAppUrl('')).toBeNull();
  });
});

describe('video helpers', () => {
  const max = 100 * 1024 * 1024;
  it('accepts mp4, mov and webm within the limits', () => {
    expect(videoMeta({ mime: 'video/mp4;codecs=avc1', size: 1000, seconds: 30 }, max)).toEqual({ mime: 'video/mp4', ext: 'mp4', size: 1000, seconds: 30 });
    expect(videoMeta({ mime: 'video/quicktime', size: 5, seconds: 0 }, max)).toMatchObject({ ext: 'mov' });
    expect(videoMeta({ mime: 'image/jpeg', size: 5 }, max)).toBeNull();
    expect(videoMeta({ mime: 'video/mp4', size: 0 }, max)).toBeNull();
    expect(videoMeta({ mime: 'video/mp4', size: max + 1 }, max)).toBe('too_large');
    expect(videoMeta({ mime: 'video/mp4', size: 10, seconds: 200 }, max)).toBe('too_large');
  });
  it('reads Drive ranges', () => {
    expect(nextOffsetFromRange('bytes=0-4194303')).toBe(4194304);
    expect(nextOffsetFromRange('')).toBe(0);
    expect(nextOffsetFromRange(null)).toBe(0);
  });
  it('checks chunk positions', () => {
    const size = VIDEO_CHUNK_BYTES * 2 + 10;
    expect(chunkFits(0, VIDEO_CHUNK_BYTES, size)).toBe(true);
    expect(chunkFits(VIDEO_CHUNK_BYTES * 2, 10, size)).toBe(true);
    expect(chunkFits(0, 1000, size)).toBe(false);
    expect(chunkFits(VIDEO_CHUNK_BYTES * 2, 11, size)).toBe(false);
    expect(chunkFits(-1, 10, size)).toBe(false);
  });
});

describe('settingYes', () => {
  it('reads yes/no settings with a default for blank', () => {
    expect(settingYes('', true)).toBe(true);
    expect(settingYes(undefined, false)).toBe(false);
    expect(settingYes('yes', false)).toBe(true);
    expect(settingYes(' No ', true)).toBe(false);
    expect(settingYes('FALSE', true)).toBe(false);
    expect(settingYes('off', true)).toBe(false);
  });
});

describe('validateUploadFields', () => {
  const types = ['Baptism', 'Ward Activity'];
  const good = { id: ID, token: TOKEN, activity: 'baptism', date: '2026-12-07', notes: ' Fun ', consent: 'social' };
  it('accepts a good upload and uses the ward spelling of the activity', () => {
    expect(validateUploadFields(good, types, NOW)).toEqual({
      id: ID,
      token: TOKEN,
      activity: 'Baptism',
      date: '2026-12-07',
      notes: 'Fun',
      consent: 'social',
    });
  });
  it('rejects unknown activities, bad IDs and bad consent', () => {
    expect(validateUploadFields({ ...good, activity: 'Party' }, types, NOW)).toBeNull();
    expect(validateUploadFields({ ...good, id: 'x' }, types, NOW)).toBeNull();
    expect(validateUploadFields({ ...good, consent: 'yes' }, types, NOW)).toBeNull();
  });
});
