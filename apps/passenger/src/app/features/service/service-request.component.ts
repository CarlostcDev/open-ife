import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AssistanceRequest } from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { Dialog } from '../../../../../../packages/ui/src/dialog';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { Preferences } from '../../core/services/preferences';
import { RequestOutbox } from './request-outbox';

@Component({
  selector: 'ife-service-request',
  imports: [Dialog, FormsModule, IfeIcon],
  templateUrl: './service-request.component.html',
  styleUrl: './service-request.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRequestComponent {
  readonly closed = output<void>();
  protected readonly prefs = inject(Preferences);
  protected readonly api = inject(OpenIfeApi);
  protected category: AssistanceRequest['category'] = 'general';
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly complete = signal(false);
  private readonly outbox = inject(RequestOutbox);

  protected async request(): Promise<void> {
    const identity = this.api.identity();
    if (this.busy() || !identity?.seat) return;
    this.busy.set(true);
    try {
      const result = await this.outbox.submit({
        type: 'assistance',
        payload: { flightId: identity.flightId, seat: identity.seat, category: this.category, idempotencyKey: crypto.randomUUID() },
      });
      this.complete.set(result !== 'rejected');
      this.notice.set(result === 'confirmed'
        ? this.prefs.text('La solicitud está registrada para la tripulación.', 'The request is registered for the crew.')
        : result === 'pending'
          ? this.prefs.text('Solicitud pendiente de envío. Si necesitas ayuda ahora, usa el pulsador físico.', 'Request queued. If you need help now, use the physical call button.')
          : this.prefs.text('La solicitud fue rechazada por el servidor.', 'The request was rejected by the server.'));
    } catch { this.notice.set(this.prefs.text('La solicitud no pudo guardarse.', 'The request could not be saved.')); }
    finally { this.busy.set(false); }
  }
}
