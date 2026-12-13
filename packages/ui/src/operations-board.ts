import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { AssistanceStatus, OrderStatus, operationsResponseSchema } from '../../contracts/src/index';
import { OpenIfeApi } from './api';
import { IfeIcon } from './icon';

@Component({
  selector: 'ife-operations',
  imports: [CurrencyPipe, DatePipe, IfeIcon],
  templateUrl: './operations-board.html',
  styleUrl: './operations-board.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationsBoard {
  readonly writable = input(false);
  readonly flightId = input<string>();
  protected readonly rows = signal<ReturnType<typeof operationsResponseSchema.parse>>({ orders: [], assistance: [] });
  protected readonly error = signal('');
  protected readonly loading = signal(true);
  protected readonly busy = signal<string | null>(null);
  protected readonly showClosed = signal(false);
  protected readonly activeOrders = computed(() => this.rows().orders.filter((order) => order.status === 'pending' || order.status === 'accepted'));
  protected readonly activeAssistance = computed(() => this.rows().assistance.filter((request) => request.status !== 'resolved'));
  protected readonly visibleOrders = computed(() => this.showClosed() ? this.rows().orders : this.activeOrders());
  protected readonly visibleAssistance = computed(() => this.showClosed() ? this.rows().assistance : this.activeAssistance());
  protected readonly orderLabels: Record<OrderStatus, string> = { pending: 'Pendiente', accepted: 'Aceptado', fulfilled: 'Entregado', cancelled: 'Cancelado' };
  protected readonly assistanceLabels: Record<AssistanceStatus, string> = { open: 'Abierta', acknowledged: 'En atención', resolved: 'Resuelta' };
  protected readonly categories = { general: 'General', medical: 'Médica', accessibility: 'Accesibilidad' };
  private readonly api = inject(OpenIfeApi);
  private requested = 0;

  constructor() {
    effect(() => { void this.refresh(this.flightId()); });
    const lifetime = new AbortController();
    this.api.watchPreviewChanges(() => { void this.refresh(this.flightId()); }, lifetime.signal);
    const timer = setInterval(() => { if (!document.hidden) void this.refresh(this.flightId()); }, 5000);
    inject(DestroyRef).onDestroy(() => {
      lifetime.abort();
      clearInterval(timer);
    });
  }

  protected async refresh(flightId = this.flightId()): Promise<void> {
    const sequence = ++this.requested;
    try {
      const result = await this.api.get<unknown>('/operations' + (flightId ? '?flightId=' + encodeURIComponent(flightId) : ''));
      if (sequence !== this.requested) return;
      this.rows.set(operationsResponseSchema.parse(result));
      this.error.set('');
    } catch {
      if (sequence === this.requested) this.error.set('No se pudo actualizar la actividad. Se muestran los últimos datos recibidos.');
    } finally { if (sequence === this.requested) this.loading.set(false); }
  }

  protected async update(kind: 'orders' | 'assistance', id: string, status: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(id);
    try {
      const flight = this.flightId();
      await this.api.patch('/' + kind + '/' + id + (flight ? '?flightId=' + encodeURIComponent(flight) : ''), { status });
      await this.refresh();
    } catch { this.error.set('El servidor no pudo guardar el cambio.'); }
    finally { this.busy.set(null); }
  }
}
