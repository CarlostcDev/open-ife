import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { OpenIfeApi } from './api';
import { Brand } from './brand';
import { IfeIcon } from './icon';
import { Theme } from './theme';

@Component({
  selector: 'ife-console-header',
  imports: [Brand, IfeIcon],
  template: `
    <a class="console-skip" href="#console-content">Saltar al contenido</a>
    <header class="console-chrome">
      <div class="console-chrome-inner">
        <div class="console-chrome-brand">
          <ife-brand />
          <span class="console-chrome-area">{{ area() }}</span>
        </div>
        <div class="console-chrome-tools">
          @if (api.demo()) { <span class="console-chrome-demo">Demostración local</span> }
          @if (showFlight() && api.identity(); as current) {
            <span class="console-chrome-flight"><ife-icon name="plane" /> Vuelo {{ current.flightId }}</span>
          }
          <div class="console-theme" role="group" aria-label="Tema">
            <button type="button" class="console-button" [attr.aria-pressed]="theme.value() === 'dark'" (click)="theme.set('dark')">Oscuro</button>
            <button type="button" class="console-button" [attr.aria-pressed]="theme.value() === 'light'" (click)="theme.set('light')">Claro</button>
          </div>
          @if (!api.demo()) {
            <button type="button" class="console-button" (click)="api.signOut()">
              <ife-icon name="logout" /> Cerrar sesión
            </button>
          }
        </div>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleHeader {
  readonly area = input.required<string>();
  readonly showFlight = input(false);
  protected readonly api = inject(OpenIfeApi);
  protected readonly theme = inject(Theme);
}
