import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const icons = {
  home: 'm3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 21v-7h6v7',
  film: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z M7 3v18m10-18v18M3 9h4m-4 6h4m10-6h4m-4 6h4',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM2 12h20m-10 10c6-6 6-14 0-20m0 20c-6-6-6-14 0-20',
  plane: 'M17 3.2a2 2 0 0 1 2.8 2.8l-3.7 4 2.9 8-2 2-4.1-6-3.5 3.6.1 3-1.6 1.6-2-4.1-4.1-2 1.6-1.6 3 .1 3.6-3.5-6-4.1 2-2 8 2.9z',
  utensils: 'M3 3v5a3 3 0 0 0 6 0V3M6 3v18m12 0V3a4 4 0 0 0-4 4v5h4',
  chat: 'M21 11.5a8.6 8.6 0 0 1-9 8.5 10 10 0 0 1-3.5-.6L3 21l1.5-4.5A8 8 0 0 1 3 11.5 8.6 8.6 0 0 1 12 3a8.6 8.6 0 0 1 9 8.5zM8 11.5h8',
  bell: 'M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8z M10 20a2 2 0 0 0 4 0',
  settings: 'M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4',
  'arrow-right': 'M4 12h15m-6-6 6 6-6 6',
  'chevron-right': 'm9 6 6 6-6 6',
  wifi: 'M2 8a15 15 0 0 1 20 0M5 11a11 11 0 0 1 14 0m-11 3a6 6 0 0 1 8 0m-4 4h.01',
  play: 'm9 5 11 7-11 7z',
  cup: 'M4 8h13v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM17 9h2a2 2 0 0 1 0 4h-2M3 21h16M8 3v2m4-2v2',
  plus: 'M5 12h14m-7-7v14',
  minus: 'M5 12h14',
  bag: 'M6 7h12l2 13H4z M9 9V6a3 3 0 0 1 6 0v3',
  phone: 'M22 16.9v2a2 2 0 0 1-2.2 2 19 19 0 0 1-8.3-3 18.7 18.7 0 0 1-5.8-5.8 19 19 0 0 1-3-8.3A2 2 0 0 1 4.7 2h2a2 2 0 0 1 2 1.7l.5 3a2 2 0 0 1-.6 2L7.3 10a15 15 0 0 0 5.8 5.8l1.3-1.3a2 2 0 0 1 2-.6l3 .5a2 2 0 0 1 2 2.5z',
  video: 'M3 6h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M17 10l5-3v10l-5-3',
  sparkles: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10zM5 3v4M3 5h4',
  send: 'm2 3 20 9-20 9 3-9zM5 12h17',
  close: 'm6 6 12 12M6 18 18 6',
  headphones: 'M3 16v-4a9 9 0 0 1 18 0v4m-14-2H5v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2zm10 0h2v6h-2a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2z',
  check: 'm4 12 5 5L20 6',
  activity: 'M2 12h5l3-7 4 14 3-7h5',
  logout: 'M10 17l5-5-5-5m5 5H3m10-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6',
  refresh: 'M20 10a8 8 0 1 0-1.5 7m1.5-14v7h-7',
  history: 'M3 12a9 9 0 1 1 2.6 6.4M3 7v5h5m4-5v5l3 2',
  pencil: 'm4 16 11-11 4 4L8 20H4zm9-9 4 4',
  users: 'M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-5-7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm5-3a4 4 0 0 1 0 7',
} as const;

export type IfeIconName = keyof typeof icons;

@Component({
  selector: 'ife-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="path()" /></svg>',
  styles: [':host { display: inline-flex; flex: 0 0 auto; width: var(--ife-icon-size, 1.35rem); height: var(--ife-icon-size, 1.35rem); } svg { display: block; width: 100%; height: 100%; }'],
})
export class IfeIcon {
  readonly name = input.required<IfeIconName>();
  protected readonly path = computed(() => icons[this.name()]);
}
