// The ONLY code that moves photos through the upload stages.
// Framework-agnostic apart from Vue's reactive(): the app
// wires it to IndexedDB and the ward scripts in queueInstance.ts; tests wire it to fakes.
//
// Rules:
//  - the photo is saved before the item, so a crash never leaves an item without its file;
//  - the local photo is deleted only once the ward answered ok (or "duplicate": it already has it);
//  - anything interrupted mid-upload resumes from a safe point on the next start;
//  - an upload holds beginBusy(), so an app update never switches in the middle of one.
import { reactive, toRaw } from 'vue';
import type { Result } from '../../api/client';
import type { ErrCode } from '../../api/contracts';
import { diag, short } from '../../shared/diagnostics';
import { KEEP_DONE_MS, isActionable, outcome } from './queueState';
import type { QueueRepository } from './repository';
import type { NewItem, QueueItem } from './types';

export interface QueueDeps {
  repository: QueueRepository;
  /** Sends one photo to its ward. Never throws for network trouble: that is a `network` result. */
  send: (item: QueueItem, photo: Blob) => Promise<Result<unknown>>;
  /** Is there a connection worth trying? (navigator.onLine in the app) */
  online: () => boolean;
  /** Mark work that an app update must not interrupt (shared/activity.ts). */
  beginBusy?: () => () => void;
  /** The ward says this device isn't approved (any more): the app re-checks its registration. */
  onAccess?: (ward: string, code: Extract<ErrCode, 'auth' | 'pending' | 'blocked'>) => void;
  now?: () => number;
}

export class UploadQueue {
  readonly state = reactive({ items: [] as QueueItem[], running: false, loaded: false });

  constructor(private readonly deps: QueueDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private async save(item: QueueItem): Promise<void> {
    // The plain object, not the reactive one: IndexedDB can't copy a Vue proxy.
    await this.deps.repository.put({ ...toRaw(item) });
  }

  /** Load what's on the device. An upload cut off mid-way is retried; old finished items are dropped. */
  async load(): Promise<void> {
    const stored = await this.deps.repository.all();
    const keep: QueueItem[] = [];
    const cutoff = this.now() - KEEP_DONE_MS;
    for (const it of stored) {
      if (it.state === 'done' && it.sentAt && Date.parse(it.sentAt) < cutoff) {
        await this.deps.repository.remove(it.id);
        continue;
      }
      if (it.state === 'uploading') {
        it.state = 'retry';
        it.nextAt = 0;
      }
      keep.push(it);
    }
    this.state.items = keep;
    this.state.loaded = true;
  }

  /** Save a new photo (file first) and start sending it. */
  async add(input: NewItem, photo: Blob): Promise<QueueItem> {
    await this.deps.repository.putBlob(input.id, photo);
    const item: QueueItem = {
      ...input,
      capturedAt: new Date(this.now()).toISOString(),
      state: 'queued',
      attempts: 0,
      nextAt: 0,
      message: '',
      sentAt: null,
    };
    await this.save(item);
    this.state.items.push(item);
    diag(`${item.kind ?? 'photo'} ${short(item.id)} saved (${Math.round(item.size / 1024)} KB, ${item.activity})`);
    void this.tick();
    return this.state.items[this.state.items.length - 1];
  }

  find(id: string): QueueItem | undefined {
    return this.state.items.find((r) => r.id === id);
  }

  /** Delete a photo (the member confirmed). Its file goes too. */
  async remove(id: string): Promise<void> {
    await this.deps.repository.remove(id);
    this.state.items = this.state.items.filter((r) => r.id !== id);
  }

  /** Remove finished items from the list (their photos are already gone from the device). */
  async clearDone(): Promise<void> {
    for (const r of this.state.items.filter((x) => x.state === 'done')) await this.deps.repository.remove(r.id);
    this.state.items = this.state.items.filter((r) => r.state !== 'done');
  }

  /**
   * Try waiting items now instead of after their backoff: on app open, back online, back on screen,
   * "Try again", or once the clerk approved the phone. `ward` limits it to one ward; `rejected`
   * also re-sends refused items (the member asked).
   */
  async retryNow(opts: { ward?: string; rejected?: boolean } = {}): Promise<void> {
    for (const it of this.state.items) {
      if (opts.ward && it.ward !== opts.ward) continue;
      const again = it.state === 'retry' || it.state === 'held' || (opts.rejected && it.state === 'rejected');
      if (!again) continue;
      it.nextAt = 0;
      if (it.state === 'rejected') {
        it.state = 'queued';
        it.message = '';
      }
      await this.save(it);
    }
    return this.tick();
  }

  private inflight: Promise<void> | null = null;
  private again = false;

  /**
   * Work through everything that can move right now. Safe to call often: a call during a pass waits for
   * it and triggers one more pass.
   */
  tick(): Promise<void> {
    if (this.inflight) {
      this.again = true;
      return this.inflight;
    }
    this.state.running = true;
    this.inflight = this.runPasses().finally(() => {
      this.inflight = null;
      this.state.running = false;
    });
    return this.inflight;
  }

  private async runPasses(): Promise<void> {
    do {
      this.again = false;
      for (const item of [...this.state.items]) {
        if (!this.deps.online()) return;
        if (isActionable(item.state) && item.nextAt <= this.now()) await this.process(item);
      }
    } while (this.again);
  }

  private async process(item: QueueItem): Promise<void> {
    const endBusy = this.deps.beginBusy?.() ?? (() => undefined);
    try {
      const photo = await this.deps.repository.getBlob(item.id);
      if (!photo) {
        item.state = 'rejected';
        item.message = 'The saved file is missing from this phone';
        await this.save(item);
        return;
      }
      item.state = 'uploading';
      item.message = '';
      const result = await this.deps.send(item, photo);
      item.attempts += 1;
      const o = outcome(result, item.attempts);
      const from = result.kind === 'err' ? result.code : result.kind;
      diag(`${item.kind ?? 'photo'} ${short(item.id)}: ${from} -> ${o.state}${o.waitMs ? ` (again in ${Math.round(o.waitMs / 1000)} s)` : ''}`);
      item.state = o.state;
      item.message = o.message;
      item.nextAt = o.waitMs ? this.now() + o.waitMs : 0;
      if (o.state === 'done') {
        item.sentAt = new Date(this.now()).toISOString();
        await this.save(item);
        // The local copy goes only after the ward confirmed.
        await this.deps.repository.removeBlob(item.id);
      } else {
        await this.save(item);
      }
      if (o.access) this.deps.onAccess?.(item.ward, o.access);
    } catch (error) {
      // Storage trouble on the phone, not the network: keep the item, try later.
      item.attempts += 1;
      item.state = 'retry';
      item.message = error instanceof Error ? error.message : String(error);
      item.nextAt = this.now() + 60_000;
      diag(`${item.kind ?? 'photo'} ${short(item.id)}: error ${item.message}`);
      await this.save(item).catch(() => undefined);
    } finally {
      endBusy();
    }
  }
}
