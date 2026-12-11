import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MenuItem, operationsResponseSchema } from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { Dialog } from '../../../../../../packages/ui/src/dialog';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { CabinData } from '../../core/services/cabin-data';
import { Preferences } from '../../core/services/preferences';
import { RequestOutbox } from './request-outbox';

@Component({
  selector: 'ife-menu',
  imports: [CurrencyPipe, Dialog, IfeIcon],
  templateUrl: './menu.component.html',
  styleUrl: './menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuComponent {
  protected readonly data = inject(CabinData);
  protected readonly prefs = inject(Preferences);
  protected readonly api = inject(OpenIfeApi);
  protected readonly outbox = inject(RequestOutbox);
  protected readonly categories = ['all', 'Comida', 'Bebidas', 'Dulces'] as const;
  protected readonly category = signal<(typeof this.categories)[number]>('all');
  protected readonly items = computed(() => this.data.menu().filter((item) => item.available && (this.category() === 'all' || this.category() === item.category)));
  protected readonly cart = signal<Record<string, { item: MenuItem; quantity: number }>>({});
  protected readonly lines = computed(() => Object.values(this.cart()));
  protected readonly count = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  protected readonly total = computed(() => this.lines().reduce((sum, line) => sum + Math.round(line.item.price * 100) * line.quantity, 0) / 100);
  protected readonly showCart = signal(false);
  protected readonly showHistory = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly historyNotice = signal('');
  protected readonly history = signal<ReturnType<typeof operationsResponseSchema.parse>>({ orders: [], assistance: [] });

  protected categoryLabel(category: string): string {
    if (category === 'Comida') return this.prefs.text('Comida', 'Meals');
    if (category === 'Bebidas') return this.prefs.text('Bebidas', 'Drinks');
    if (category === 'Dulces') return this.prefs.text('Dulces', 'Desserts');
    return this.prefs.text('Todos', 'All');
  }

  protected status(value: string): string {
    switch (value) {
      case 'pending': return this.prefs.text('Pendiente', 'Pending');
      case 'accepted': return this.prefs.text('Aceptado', 'Accepted');
      case 'fulfilled': return this.prefs.text('Entregado', 'Delivered');
      case 'cancelled': return this.prefs.text('Cancelado', 'Cancelled');
      case 'open': return this.prefs.text('Abierta', 'Open');
      case 'acknowledged': return this.prefs.text('En atención', 'In progress');
      case 'resolved': return this.prefs.text('Resuelta', 'Resolved');
      default: return value;
    }
  }

  protected change(item: MenuItem, delta: number): void {
    this.cart.update((current) => {
      const quantity = (current[item.id]?.quantity ?? 0) + delta;
      if (quantity > 10 || (quantity === 1 && !current[item.id] && Object.keys(current).length >= 12)) return current;
      if (quantity >= 1) return { ...current, [item.id]: { item, quantity } };
      return Object.fromEntries(Object.entries(current).filter(([id]) => id !== item.id));
    });
  }

  protected async send(): Promise<void> {
    const identity = this.api.identity();
    if (!identity?.seat || !this.count() || this.busy()) return;
    this.busy.set(true);
    try {
      const result = await this.outbox.submit({
        type: 'orders',
        payload: {
          flightId: identity.flightId, seat: identity.seat, idempotencyKey: crypto.randomUUID(),
          lines: this.lines().map(({ item, quantity }) => ({ productId: item.id, quantity })),
        },
      });
      if (result === 'rejected') {
        this.notice.set(this.prefs.text('Pedido rechazado. Revisa la disponibilidad.', 'Order rejected. Check availability.'));
        return;
      }
      this.cart.set({});
      this.showCart.set(false);
      this.notice.set(result === 'confirmed'
        ? this.prefs.text('Pedido registrado para la tripulación.', 'Order registered for the crew.')
        : this.prefs.text('Pedido pendiente de envío.', 'Order queued for delivery.'));
    } catch { this.notice.set(this.prefs.text('No se pudo guardar el pedido.', 'The order could not be saved.')); }
    finally { this.busy.set(false); }
  }

  protected async openHistory(): Promise<void> {
    this.showHistory.set(true);
    this.historyNotice.set('');
    try {
      this.history.set(operationsResponseSchema.parse(await this.api.get<unknown>('/operations')));
    } catch { this.historyNotice.set(this.prefs.text('No se pudo consultar la actividad.', 'Activity could not be loaded.')); }
  }
}
