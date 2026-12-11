import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';

@Component({
  selector: 'ife-dialog',
  template: `
    <dialog #dialog aria-labelledby="dialog-title" (close)="closed.emit()">
      <header>
        <h2 id="dialog-title">{{ title() }}</h2>
        <button type="button" aria-label="Cerrar / Close" (click)="dialog.close()">×</button>
      </header>
      <ng-content />
    </dialog>
  `,
  styleUrl: './dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dialog {
  readonly title = input.required<string>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  constructor() { afterNextRender(() => this.dialog().nativeElement.showModal()); }
}
