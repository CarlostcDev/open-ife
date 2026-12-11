import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'ife-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M6 22 17 10h17L23 22H6ZM6 30l6-6h9l-6 6H6ZM27 22l7-8v8l-7 8v-8Z" fill="currentColor" />
    </svg>
    <span>OpenIFE</span>
  `,
  styleUrl: './brand.scss',
})
export class Brand {}
