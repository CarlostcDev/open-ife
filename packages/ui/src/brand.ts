import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'ife-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M37.7 16.2A15.7 15.7 0 1 0 29.8 38.6l-2.6-4.1a10.9 10.9 0 1 1 6.1-15.8z" fill="currentColor"/>
      <path d="M9 33.9 42 13.2l-7.5 18.5-3.8-7-13.9 8.6z" fill="currentColor"/>
      <path d="m31 35.9 7.8-2.5-4 5.2z" fill="currentColor" opacity=".66"/>
    </svg>
    <span>Open<span>IFE</span></span>
  `,
  styleUrl: './brand.scss',
})
export class Brand {}
