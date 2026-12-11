import { DestroyRef, DOCUMENT, Injectable, inject, signal } from '@angular/core';

type ThemeMode = 'dark' | 'light';

const storageKey = 'openife.theme';

@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  private readonly mode = signal<ThemeMode>('dark');
  readonly value = this.mode.asReadonly();

  constructor() {
    this.apply(this.load());
    const synchronize = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) this.apply(this.load());
    };
    this.window?.addEventListener('storage', synchronize);
    inject(DestroyRef).onDestroy(() => this.window?.removeEventListener('storage', synchronize));
  }

  set(mode: ThemeMode): void {
    this.apply(mode);
    try { this.window?.localStorage.setItem(storageKey, mode); } catch {}
  }

  private load(): ThemeMode {
    try { return this.window?.localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark'; }
    catch { return 'dark'; }
  }

  private apply(mode: ThemeMode): void {
    this.mode.set(mode);
    this.document.documentElement.dataset['theme'] = mode;
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#101114' : '#f6f6f3');
  }
}
