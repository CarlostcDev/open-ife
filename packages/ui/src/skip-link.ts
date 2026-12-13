import { Directive, ElementRef, inject } from '@angular/core';

@Directive({ selector: 'a[ifeSkipLink]', host: { '(click)': 'focusTarget($event)' } })
export class SkipLink {
  private readonly link = inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement;

  protected focusTarget(event: MouseEvent): void {
    const id = this.link.hash.slice(1);
    const target = this.link.ownerDocument.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
}
