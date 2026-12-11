import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { Dialog } from '../../../../../../packages/ui/src/dialog';
import { Theme } from '../../../../../../packages/ui/src/theme';
import { Preferences } from '../../core/services/preferences';
import { RequestOutbox } from '../service/request-outbox';

@Component({
  selector: 'ife-settings',
  imports: [FormsModule, Dialog],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  readonly closed = output<void>();
  protected readonly api = inject(OpenIfeApi);
  protected readonly prefs = inject(Preferences);
  protected readonly theme = inject(Theme);
  protected readonly outbox = inject(RequestOutbox);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected async changeSeat(seat: string): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.demoLogin(seat);
      this.closed.emit();
    } catch { this.error.set(this.prefs.text('Asiento no disponible.', 'Seat unavailable.')); }
    finally { this.busy.set(false); }
  }
}
