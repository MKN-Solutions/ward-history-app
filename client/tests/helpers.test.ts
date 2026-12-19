import { beforeEach, describe, expect, it } from 'vitest';
import { fitSize } from '../src/shared/capture/shrinkPhoto';
import { luminance, textOn } from '../src/ward/branding';
import { loadPrefs, localToday, savePrefs } from '../src/features/capture/capturePrefs';
import { isAppleMobile, isDesktop, isInAppBrowser } from '../src/shared/device/installed';
import { deviceLabel } from '../src/api/ward';
import { addWard, importWardFromUrl, isWardId, removeWard, wardState } from '../src/ward/wards';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S911U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const FACEBOOK = IPHONE + ' [FBAN/FBIOS;FBAV/450.0]';

describe('fitSize', () => {
  it('shrinks the longer side to maxSide and never enlarges', () => {
    expect(fitSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(fitSize(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});

describe('branding', () => {
  it('picks readable text for the ward color', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1);
    expect(textOn('#1f5f8b')).toBe('#ffffff');
    expect(textOn('#ffe066')).toBe('#11161d');
  });
});

describe('device detection', () => {
  it('tells phones, computers and in-app browsers apart', () => {
    expect(isAppleMobile(IPHONE)).toBe(true);
    expect(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true); // iPad
    expect(isDesktop(WINDOWS)).toBe(true);
    expect(isDesktop(ANDROID)).toBe(false);
    expect(isInAppBrowser(FACEBOOK)).toBe(true);
    expect(isInAppBrowser(IPHONE)).toBe(false);
  });
  it('labels devices for the clerk', () => {
    expect(deviceLabel(IPHONE)).toBe('iPhone · Safari');
    expect(deviceLabel(ANDROID)).toBe('Android · Chrome');
    expect(deviceLabel(WINDOWS)).toBe('Windows · Chrome');
  });
});

describe('capture prefs', () => {
  beforeEach(() => localStorage.clear());
  it('remember the activity for the rest of the day only', () => {
    savePrefs('w1', { activity: 'Baptism', date: '2026-12-07', consent: 'social' }, '2026-12-18');
    expect(loadPrefs('w1', ['Baptism'], '2026-12-18')).toEqual({ activity: 'Baptism', date: '2026-12-07', consent: 'social' });
    expect(loadPrefs('w1', ['Baptism'], '2026-12-19').activity).toBe('');
    expect(loadPrefs('w1', ['Other'], '2026-12-18').activity).toBe(''); // the ward removed it
  });
  it('localToday uses the phone time zone', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});

describe('wards', () => {
  beforeEach(() => {
    localStorage.clear();
    wardState.wards = [];
    wardState.activeId = '';
  });
  it('imports ?w= links and keeps one token per ward', () => {
    expect(importWardFromUrl('?w=bad id')).toBeNull();
    const id = importWardFromUrl('?w=AKfycbExampleDeploymentId123');
    expect(id).toBe('AKfycbExampleDeploymentId123');
    const token = wardState.wards[0].token;
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    importWardFromUrl('?w=AKfycbExampleDeploymentId123');
    expect(wardState.wards).toHaveLength(1);
    expect(wardState.wards[0].token).toBe(token);
    expect(JSON.parse(localStorage.getItem('wh.wards')!)[0].token).toBe(token);
  });
  it('switches to another ward when the active one is forgotten', () => {
    addWard('AKfycbFirstWardDeployment1');
    addWard('AKfycbSecondWardDeployment');
    removeWard('AKfycbSecondWardDeployment');
    expect(wardState.activeId).toBe('AKfycbFirstWardDeployment1');
    expect(isWardId('x')).toBe(false);
  });
});
