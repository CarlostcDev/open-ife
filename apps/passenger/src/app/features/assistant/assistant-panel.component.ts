import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { assistantResponseSchema } from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { Preferences } from '../../core/services/preferences';

interface Message { author: 'user' | 'assistant'; text: string; }

@Component({
  selector: 'ife-assistant-panel',
  imports: [FormsModule, IfeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant-panel.component.html',
  styleUrl: './assistant-panel.component.scss',
})
export class AssistantPanelComponent {
  protected readonly api = inject(OpenIfeApi);
  protected readonly prefs = inject(Preferences);
  protected question = '';
  protected readonly loading = signal(false);
  protected readonly messages = signal<Message[]>([]);

  protected async ask(question: string): Promise<void> {
    const text = question.trim();
    if (!text || this.loading()) return;
    this.messages.update((messages) => [...messages, { author: 'user', text }]);
    this.question = '';
    this.loading.set(true);
    try {
      const result = assistantResponseSchema.parse(await this.api.post<unknown>('/assistant', {
        question: text, locale: this.prefs.value().language,
      }));
      this.reply(result.answer + (result.source === 'demo' ? this.prefs.text(' · Modo demo', ' · Demo mode') : ''));
    } catch {
      this.reply(this.prefs.text('El asistente no está disponible en este momento.', 'The assistant is currently unavailable.'));
    } finally { this.loading.set(false); }
  }

  private reply(text: string): void {
    this.messages.update((messages) => [...messages, { author: 'assistant' as const, text }].slice(-30));
  }
}
