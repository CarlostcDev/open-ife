import { describe, expect, it } from 'vitest';
import { OfflineQueue } from './offline-queue.js';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

describe('OfflineQueue', () => {
  it('persists operations and removes acknowledged entries', () => {
    const queue = new OfflineQueue('test', new MemoryStorage());
    const entry = queue.add({ kind: 'order' });
    expect(queue.all()).toHaveLength(1);
    queue.remove(entry.id);
    expect(queue.all()).toHaveLength(0);
  });
});
