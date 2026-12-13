import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { z } from 'zod';
import { ApiError, OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { assistanceRequestSchema, assistanceResultSchema, orderRequestSchema, orderResultSchema } from '../../../../../../packages/contracts/src/index';

const operation = z.discriminatedUnion('type', [
  z.object({ type: z.literal('orders'), payload: orderRequestSchema, rejected: z.boolean().optional() }),
  z.object({ type: z.literal('assistance'), payload: assistanceRequestSchema, rejected: z.boolean().optional() }),
]);
type Operation = z.infer<typeof operation>;

@Injectable({ providedIn: 'root' })
export class RequestOutbox {
  private readonly api = inject(OpenIfeApi);
  private readonly queue = signal<Operation[]>([]);
  readonly pending = this.queue.asReadonly();
  private active = '';
  private task: Promise<void> | null = null;

  constructor() {
    const retry = () => { if ((this.api.preview || navigator.onLine) && this.queue().some((item) => !item.rejected)) void this.flush(); };
    effect(() => {
      const identity = this.api.identity();
      this.active = identity?.seat ? 'openife.outbox:' + identity.flightId + ':' + identity.subject + ':' + identity.seat : '';
      this.queue.set(this.read(this.active));
      retry();
    });
    const timer = setInterval(retry, 12000);
    window.addEventListener('online', retry);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('online', retry);
    });
  }

  async submit(item: Operation): Promise<'confirmed' | 'pending' | 'rejected'> {
    if (!this.active) throw new Error('SESSION_REQUIRED');
    if (this.queue().length >= 40) throw new Error('OUTBOX_FULL');
    const validated = operation.parse(item);
    const key = this.active;
    this.save(key, [...this.queue(), validated]);
    await this.flush();
    const queued = this.read(key).find((entry) => entry.payload.idempotencyKey === item.payload.idempotencyKey);
    if (!queued) return 'confirmed';
    return queued.rejected ? 'rejected' : 'pending';
  }

  removeRejected(id: string): void {
    this.save(this.active, this.queue().filter((item) => !item.rejected || item.payload.idempotencyKey !== id));
  }

  flush(): Promise<void> {
    if (this.task) return this.task;
    const key = this.active;
    if (!key || (!this.api.preview && !navigator.onLine)) return Promise.resolve();
    this.task = this.deliver(key).finally(() => { this.task = null; });
    return this.task;
  }

  private async deliver(key: string): Promise<void> {
    for (const item of this.read(key)) {
      if (this.active !== key) return;
      if (item.rejected) continue;
      const id = item.payload.idempotencyKey;
      try {
        const response = await this.api.post<unknown>('/' + item.type, item.payload);
        const accepted = item.type === 'orders' ? orderResultSchema.parse(response) : assistanceResultSchema.parse(response);
        if (accepted.id !== id) throw new Error('INVALID_ACK');
        this.save(key, this.read(key).filter((entry) => entry.payload.idempotencyKey !== id));
      } catch (error) {
        if (!(error instanceof ApiError) || ![400, 403, 404, 409, 422].includes(error.status)) return;
        this.save(key, this.read(key).map((entry) => entry.payload.idempotencyKey === id ? { ...entry, rejected: true } : entry));
      }
    }
  }

  private read(key: string): Operation[] {
    try {
      const items = z.array(operation).safeParse(JSON.parse(localStorage.getItem(key) ?? '[]'));
      return items.success ? items.data : [];
    } catch { return []; }
  }

  private save(key: string, operations: Operation[]): void {
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(operations));
    if (this.active === key) this.queue.set(operations);
  }
}
