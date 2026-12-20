import { describe, expect, it } from 'vitest';
import { clock, videoProblem } from '../src/features/capture/addVideo';
import { pickVideoFormat } from '../src/shared/capture/videoFormat';

describe('video limits', () => {
  it('accepts up to 2 minutes and 100 MB', () => {
    expect(videoProblem(25 * 1024 * 1024, 120)).toBe('');
    expect(videoProblem(1000, 0)).toBe(''); // length unknown: the ward checks the size
  });
  it('explains a video that is too long, and what to do', () => {
    expect(videoProblem(1000, 185)).toContain('3:05 long');
    expect(videoProblem(1000, 185)).toContain('trim it');
  });
  it('explains a video that is too large', () => {
    expect(videoProblem(150 * 1024 * 1024, 60)).toContain('too large (150 MB)');
  });
  it('shows lengths as m:ss', () => {
    expect(clock(4)).toBe('0:04');
    expect(clock(120)).toBe('2:00');
  });
});

describe('pickVideoFormat', () => {
  it('records MP4 when the browser can', () => {
    expect(pickVideoFormat((t) => t === 'video/mp4').supported).toBe(true);
    expect(pickVideoFormat(() => false).supported).toBe(false);
  });
});
