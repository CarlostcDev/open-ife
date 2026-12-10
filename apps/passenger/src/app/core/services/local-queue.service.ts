import { Injectable, signal } from '@angular/core';
import { QueueEntry } from '../models/flight.model';

@Injectable({ providedIn: 'root' })
export class LocalQueueService {
  readonly pending = signal<readonly QueueEntry<unknown>[]>(this.read());

  enqueue<T>(type: QueueEntry<T>['type'], payload: T): QueueEntry<T> {
    const entry: QueueEntry<T> = { id: crypto.randomUUID(), type, payload, createdAt: new Date().toISOString() };
    this.pending.update((entries) => [...entries, entry]);
    this.persist();
    return entry;
  }

  clear(): void {
    this.pending.set([]);
    this.persist();
  }

  private read(): readonly QueueEntry<unknown>[] {
    try {
      const raw = localStorage.getItem('openife.queue');
      return raw ? (JSON.parse(raw) as readonly QueueEntry<unknown>[]) : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    localStorage.setItem('openife.queue', JSON.stringify(this.pending()));
  }
}
