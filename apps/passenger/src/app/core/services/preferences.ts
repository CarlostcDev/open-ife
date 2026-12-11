import { Injectable, effect, signal } from '@angular/core';
import { z } from 'zod';

const schema = z.object({
  language: z.enum(['ES', 'EN']), brightness: z.number().min(45).max(100),
  volume: z.number().min(0).max(100), captions: z.boolean(), contrast: z.boolean(),
  largeText: z.boolean(), reducedMotion: z.boolean(),
});
type Settings = z.infer<typeof schema>;

const defaults: Settings = { language: 'ES', brightness: 100, volume: 65, captions: false, contrast: false, largeText: false, reducedMotion: false };

@Injectable({ providedIn: 'root' })
export class Preferences {
  readonly value = signal(this.load());

  constructor() {
    effect(() => {
      const current = this.value();
      document.documentElement.lang = current.language.toLowerCase();
      document.documentElement.classList.toggle('ife-high-contrast', current.contrast);
      document.documentElement.classList.toggle('ife-large-text', current.largeText);
      document.documentElement.classList.toggle('ife-reduce-motion', current.reducedMotion);
      localStorage.setItem('openife.preferences', JSON.stringify(current));
    });
  }

  update<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.value.update((current) => ({ ...current, [key]: value }));
  }

  text(es: string, en: string): string { return this.value().language === 'ES' ? es : en; }

  private load(): Settings {
    try {
      const parsed = schema.safeParse(JSON.parse(localStorage.getItem('openife.preferences') ?? 'null'));
      return parsed.success ? parsed.data : defaults;
    } catch { return defaults; }
  }
}
