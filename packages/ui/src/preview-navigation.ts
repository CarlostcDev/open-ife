import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { APP_ROLE } from './runtime';

@Component({
  selector: 'ife-preview-navigation',
  template: `
    <nav [attr.aria-label]="english() ? 'Demo panels' : 'Paneles de la demo'">
      <span>{{ english() ? 'Demo panels' : 'Paneles de la demo' }}</span>
      @for (link of links; track link.role) {
        @if (link.role !== role) {
          <a [href]="base + link.path">{{ english() ? link.en : link.es }}</a>
        }
      }
    </nav>
    <p>{{ english() ? 'The demo saves changes in this browser.' : 'La demo guarda los cambios en este navegador.' }}</p>
  `,
  styles: [`
    :host { display: block; }
    nav { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .6rem; }
    nav span { margin-inline-end: .4rem; font-weight: 650; }
    a { display: inline-flex; align-items: center; min-height: var(--ife-touch); padding-inline: .85rem; background: var(--ife-raised); font-weight: 600; }
    a:hover { background: var(--ife-hover); }
    p { margin: .55rem 0 0; color: var(--ife-muted); font-size: .9rem; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreviewNavigation {
  readonly english = input(false);
  protected readonly role = inject(APP_ROLE);
  protected readonly base = this.role === 'passenger' ? './' : '../';
  protected readonly links = [
    { role: 'passenger', path: '', es: 'Cabina', en: 'Cabin' },
    { role: 'crew', path: 'crew/', es: 'Tripulación', en: 'Crew' },
    { role: 'admin', path: 'admin/', es: 'Administración', en: 'Administration' },
  ] as const;
}
