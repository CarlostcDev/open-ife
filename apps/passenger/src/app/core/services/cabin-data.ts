import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { z } from 'zod';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { CatalogItem, FlightResponse, MenuItem, catalogItemSchema, flightResponseSchema, menuItemSchema } from '../../../../../../packages/contracts/src/index';

const catalogSchema = z.object({ items: z.array(catalogItemSchema) });
const menuSchema = z.object({ items: z.array(menuItemSchema) });

@Injectable({ providedIn: 'root' })
export class CabinData {
  private readonly api = inject(OpenIfeApi);
  readonly flight = signal<FlightResponse | null>(null);
  readonly catalog = signal<CatalogItem[]>([]);
  readonly menu = signal<MenuItem[]>([]);
  readonly connectivity = signal<'connecting' | 'online' | 'offline'>('connecting');
  private active = '';

  constructor() {
    const refresh = () => { if (!document.hidden) void this.refresh(); };
    const lifetime = new AbortController();
    this.api.watchPreviewChanges(() => { void this.refresh(); }, lifetime.signal);
    const timer = setInterval(refresh, 12000);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    document.addEventListener('visibilitychange', refresh);
    effect(() => {
      const current = this.api.identity();
      this.active = current ? current.flightId + ':' + current.subject : '';
      this.flight.set(null);
      this.catalog.set([]);
      this.menu.set([]);
      if (current) void this.refresh();
    });
    inject(DestroyRef).onDestroy(() => {
      lifetime.abort();
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
      document.removeEventListener('visibilitychange', refresh);
    });
  }

  async refresh(): Promise<void> {
    if (!this.active) return;
    const scope = this.active;
    const tasks = await Promise.allSettled([
      this.load(scope, '/flight', flightResponseSchema, (data) => this.flight.set(data)),
      this.load(scope, '/catalog', catalogSchema, (data) => this.catalog.set(data.items)),
      this.load(scope, '/menu', menuSchema, (data) => this.menu.set(data.items)),
    ]);
    if (scope === this.active) this.connectivity.set(tasks[0]?.status === 'fulfilled' ? 'online' : 'offline');
  }

  async advance(): Promise<void> {
    if (!this.api.demo()) return;
    await this.api.post('/simulator/advance', {});
    await this.refresh();
  }

  private async load<T>(scope: string, path: string, schema: z.ZodType<T>, accept: (data: T) => void): Promise<void> {
    const key = 'openife.read.' + scope + path;
    try {
      const cached = schema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
      if (cached.success && this.connectivity() !== 'online' && scope === this.active) accept(cached.data);
    } catch { }
    const result = schema.parse(await this.api.get<unknown>(path));
    if (scope !== this.active) return;
    accept(result);
    try { localStorage.setItem(key, JSON.stringify(result)); } catch { }
  }
}
