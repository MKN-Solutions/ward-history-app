import { describe, expect, it, vi } from 'vitest';
import type { Result } from '../src/api/client';
import { MemoryQueueRepository } from '../src/features/queue/repository';
import type { NewItem, QueueItem } from '../src/features/queue/types';
import { UploadQueue } from '../src/features/queue/uploadQueue';

const WARD = 'AKfycbExampleDeploymentId123';

function newItem(id: string): NewItem {
  return { id, ward: WARD, activity: 'Baptism', date: '2026-12-07', notes: '', consent: 'historyOnly', thumb: '', size: 3 };
}

function setup(answers: Array<Result<unknown>>, online = true) {
  const repository = new MemoryQueueRepository();
  let clock = 1_000_000;
  const sent: string[] = [];
  const send = vi.fn(async (item: QueueItem) => {
    sent.push(item.id);
    return answers.shift() ?? { kind: 'ok' as const, data: {} };
  });
  const onAccess = vi.fn();
  let busy = 0;
  const queue = new UploadQueue({
    repository,
    send,
    online: () => online,
    onAccess,
    beginBusy: () => {
      busy++;
      return () => busy--;
    },
    now: () => clock,
  });
  return { queue, repository, send, sent, onAccess, advance: (ms: number) => (clock += ms), busy: () => busy };
}

const blob = () => new Blob(['abc'], { type: 'image/jpeg' });

describe('UploadQueue', () => {
  it('sends a new photo and deletes the local copy only after ok', async () => {
    const t = setup([{ kind: 'ok', data: {} }]);
    await t.queue.add(newItem('a'), blob());
    await t.queue.tick();
    const it = t.queue.find('a')!;
    expect(it.state).toBe('done');
    expect(it.sentAt).not.toBeNull();
    expect(t.repository.blobs.has('a')).toBe(false);
    expect(t.repository.items.get('a')!.state).toBe('done');
    expect(t.busy()).toBe(0);
  });

  it('keeps the photo and backs off when there is no answer, then retries with the same ID', async () => {
    const t = setup([{ kind: 'network', reason: 'timeout' }, { kind: 'err', code: 'duplicate' }]);
    await t.queue.add(newItem('a'), blob());
    await t.queue.tick();
    expect(t.queue.find('a')!.state).toBe('retry');
    expect(t.repository.blobs.has('a')).toBe(true);

    await t.queue.tick(); // too early: nothing sent
    expect(t.send).toHaveBeenCalledTimes(1);

    t.advance(2_000);
    await t.queue.tick();
    expect(t.sent).toEqual(['a', 'a']);
    expect(t.queue.find('a')!.state).toBe('done'); // the first try had got through
  });

  it('sends nothing while offline', async () => {
    const t = setup([], false);
    await t.queue.add(newItem('a'), blob());
    await t.queue.tick();
    expect(t.send).not.toHaveBeenCalled();
    expect(t.queue.find('a')!.state).toBe('queued');
  });

  it('holds photos while the phone waits for approval, and sends them on retryNow', async () => {
    const t = setup([{ kind: 'err', code: 'pending' }, { kind: 'ok', data: {} }]);
    await t.queue.add(newItem('a'), blob());
    await t.queue.tick();
    expect(t.queue.find('a')!.state).toBe('held');
    expect(t.onAccess).toHaveBeenCalledWith(WARD, 'pending');

    await t.queue.retryNow({ ward: WARD });
    expect(t.queue.find('a')!.state).toBe('done');
  });

  it('leaves a refused photo for the member, and sends it again when asked', async () => {
    const t = setup([{ kind: 'err', code: 'invalid' }, { kind: 'ok', data: {} }]);
    await t.queue.add(newItem('a'), blob());
    await t.queue.tick();
    expect(t.queue.find('a')!.state).toBe('rejected');
    await t.queue.retryNow();
    expect(t.queue.find('a')!.state).toBe('rejected');
    await t.queue.retryNow({ rejected: true });
    expect(t.queue.find('a')!.state).toBe('done');
  });

  it('resumes an upload cut off by a crash, and drops week-old finished items', async () => {
    const t = setup([]);
    const base = { ...newItem('x'), capturedAt: '2026-12-01T00:00:00Z', attempts: 1, nextAt: 0, message: '', sentAt: null };
    await t.repository.put({ ...base, id: 'cut', state: 'uploading' });
    await t.repository.putBlob('cut', blob());
    await t.repository.put({ ...base, id: 'old', state: 'done', sentAt: '1969-12-01T00:00:00Z' });
    await t.queue.load();
    expect(t.queue.find('cut')!.state).toBe('retry');
    expect(t.queue.find('old')).toBeUndefined();
    expect(t.repository.items.has('old')).toBe(false);
  });

  it('marks an item whose photo is missing instead of failing forever', async () => {
    const t = setup([]);
    await t.repository.put({ ...newItem('a'), capturedAt: '2026-12-01T00:00:00Z', state: 'queued', attempts: 0, nextAt: 0, message: '', sentAt: null });
    await t.queue.load(); // its photo was never saved
    await t.queue.tick();
    expect(t.send).not.toHaveBeenCalled();
    expect(t.queue.find('a')!.state).toBe('rejected');
  });
});
