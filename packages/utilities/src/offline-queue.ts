export interface QueuedOperation<T> { readonly id: string; readonly createdAt: string; readonly payload: T; }

export class OfflineQueue<T> {
  private readonly key: string;

  constructor(name: string, private readonly storage: Storage) { this.key = `openife.${name}`; }

  all(): readonly QueuedOperation<T>[] {
    try { return JSON.parse(this.storage.getItem(this.key) ?? '[]') as readonly QueuedOperation<T>[]; } catch { return []; }
  }

  add(payload: T): QueuedOperation<T> {
    const entry = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), payload };
    this.storage.setItem(this.key, JSON.stringify([...this.all(), entry]));
    return entry;
  }

  remove(id: string): void { this.storage.setItem(this.key, JSON.stringify(this.all().filter((entry) => entry.id !== id))); }
}
