import { describe, expect, it } from 'vitest';
import { backoff, isActionable, outcome } from '../src/features/queue/queueState';

describe('backoff', () => {
  it('follows 2 s, 5 s, 15 s, 1 min, then 5 min', () => {
    expect([1, 2, 3, 4, 5, 9].map(backoff)).toEqual([2000, 5000, 15000, 60000, 300000, 300000]);
  });
});

describe('outcome', () => {
  it('ok and duplicate both finish the item', () => {
    expect(outcome({ kind: 'ok', data: {} }, 1).state).toBe('done');
    expect(outcome({ kind: 'err', code: 'duplicate' }, 3).state).toBe('done');
  });
  it('network trouble retries with backoff', () => {
    expect(outcome({ kind: 'network', reason: 'offline' }, 2)).toMatchObject({ state: 'retry', waitMs: 5000, message: 'No connection' });
    expect(outcome({ kind: 'network', reason: 'not-json' }, 1).state).toBe('retry');
    expect(outcome({ kind: 'err', code: 'server' }, 1).state).toBe('retry');
  });
  it('rate limiting waits at least a minute', () => {
    expect(outcome({ kind: 'err', code: 'rate_limited' }, 1).waitMs).toBe(60000);
  });
  it('approval problems hold the item and report access', () => {
    expect(outcome({ kind: 'err', code: 'pending' }, 1)).toMatchObject({ state: 'held', access: 'pending' });
    expect(outcome({ kind: 'err', code: 'blocked' }, 1)).toMatchObject({ state: 'held', access: 'blocked' });
    expect(outcome({ kind: 'err', code: 'auth' }, 1)).toMatchObject({ state: 'held', access: 'auth' });
  });
  it('a refused photo waits for the member', () => {
    expect(outcome({ kind: 'err', code: 'invalid' }, 1).state).toBe('rejected');
    expect(outcome({ kind: 'err', code: 'too_large' }, 1).state).toBe('rejected');
    expect(isActionable('rejected')).toBe(false);
    expect(isActionable('held')).toBe(true);
  });
});
