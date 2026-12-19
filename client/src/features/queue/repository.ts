// Where queue items and their photos live on the device. The queue only talks to this interface,
// so tests use the in-memory version and the app uses IndexedDB (Dexie).
import Dexie, { type Table } from 'dexie';
import type { QueueItem } from './types';

export interface QueueRepository {
  all(): Promise<QueueItem[]>;
  put(item: QueueItem): Promise<void>;
  remove(id: string): Promise<void>;
  putBlob(id: string, blob: Blob): Promise<void>;
  getBlob(id: string): Promise<Blob | undefined>;
  removeBlob(id: string): Promise<void>;
}

interface StoredBlob {
  id: string;
  blob: Blob;
}

class WardHistoryDatabase extends Dexie {
  items!: Table<QueueItem, string>;
  blobs!: Table<StoredBlob, string>;

  constructor() {
    super('ward-history');
    this.version(1).stores({
      items: 'id, state, capturedAt, ward',
      blobs: 'id',
    });
  }
}

/** IndexedDB, via Dexie. Photos are kept separate so listing the queue stays fast. */
export class DexieQueueRepository implements QueueRepository {
  private readonly db = new WardHistoryDatabase();

  all() {
    return this.db.items.orderBy('capturedAt').toArray();
  }
  async put(item: QueueItem) {
    await this.db.items.put(item);
  }
  async remove(id: string) {
    await this.db.transaction('rw', this.db.items, this.db.blobs, async () => {
      await this.db.items.delete(id);
      await this.db.blobs.delete(id);
    });
  }
  async putBlob(id: string, blob: Blob) {
    await this.db.blobs.put({ id, blob });
  }
  async getBlob(id: string) {
    return (await this.db.blobs.get(id))?.blob;
  }
  async removeBlob(id: string) {
    await this.db.blobs.delete(id);
  }
}

/** For tests. */
export class MemoryQueueRepository implements QueueRepository {
  readonly items = new Map<string, QueueItem>();
  readonly blobs = new Map<string, Blob>();

  async all() {
    return [...this.items.values()].map((r) => ({ ...r })).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }
  async put(item: QueueItem) {
    // Copied the way IndexedDB copies (a Vue proxy anywhere inside fails here as it does on a phone)
    this.items.set(item.id, structuredClone(item));
  }
  async remove(id: string) {
    this.items.delete(id);
    this.blobs.delete(id);
  }
  async putBlob(id: string, blob: Blob) {
    this.blobs.set(id, blob);
  }
  async getBlob(id: string) {
    return this.blobs.get(id);
  }
  async removeBlob(id: string) {
    this.blobs.delete(id);
  }
}
