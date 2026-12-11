import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';
import { IfeIcon } from './icon';

let nextDialog = 0;

@Component({
  selector: 'ife-dialog',
  imports: [IfeIcon],
  template: `
    <dialog #dialog [attr.aria-labelledby]="titleId" (close)="closed.emit()">
      <header>
        <h2 [id]="titleId">{{ title() }}</h2>
        <button type="button" aria-label="Cerrar / Close" (click)="dialog.close()"><ife-icon name="close" /></button>
      </header>
      <div class="dialog-body"><ng-content /></div>
    </dialog>
  `,
  styleUrl: './dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dialog {
  protected readonly titleId = 'ife-dialog-title-' + nextDialog++;
  readonly title = input.required<string>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  constructor() { afterNextRender(() => this.dialog().nativeElement.showModal()); }
}
