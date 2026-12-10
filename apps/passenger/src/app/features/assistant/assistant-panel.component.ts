import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatMessage } from '../../core/models/flight.model';
import { AssistantService } from '../../core/services/assistant.service';

@Component({
  selector: 'ife-assistant-panel',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="assistant-panel" aria-label="Asistente de vuelo">
      <div class="section-heading compact"><span class="eyebrow">AETHER / ASISTENTE</span><span class="live-dot">Disponible</span></div>
      <div class="assistant-intro"><span class="orb">✦</span><div><strong>¿Qué te gustaría saber?</strong><p>Destino, vuelo y servicios a bordo.</p></div></div>
      <div class="chat-log" aria-live="polite">
        @for (message of messages(); track message.id) { <p [class.user]="message.author === 'user'">{{ message.text }}</p> }
      </div>
      <form (ngSubmit)="submit()" class="ask-form"><input [(ngModel)]="question" name="question" maxlength="280" placeholder="Pregunta a Aether" aria-label="Pregunta a Aether" /><button type="submit" [disabled]="loading()">{{ loading() ? '···' : '↗' }}</button></form>
      <div class="suggestions"><button (click)="ask('¿Qué tiempo hace en Reikiavik?')">Tiempo en destino</button><button (click)="ask('¿Cuándo aterrizamos?')">Hora de llegada</button></div>
    </section>
  `,
  styles: [':host { display: block; min-width: 0; }'],
})
export class AssistantPanelComponent {
  protected question = '';
  protected readonly loading = signal(false);
  protected readonly messages = signal<readonly ChatMessage[]>([]);

  constructor(private readonly assistant: AssistantService) {}

  protected submit(): void { this.ask(this.question); }

  protected async ask(question: string): Promise<void> {
    const text = question.trim();
    if (!text || this.loading()) return;
    this.messages.update((messages) => [...messages, { id: crypto.randomUUID(), author: 'user', text, sentAt: new Date().toISOString() }]);
    this.question = '';
    this.loading.set(true);
    const reply = await this.assistant.ask(text);
    this.messages.update((messages) => [...messages, { id: crypto.randomUUID(), author: 'assistant', text: reply.source === 'demo' ? `${reply.text} · Modo demo local` : reply.text, sentAt: new Date().toISOString() }]);
    this.loading.set(false);
  }
}
