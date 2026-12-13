import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IfeIcon } from '../../../../../../packages/ui/src/icon';
import { Preferences } from '../../core/services/preferences';
import { SeatConversation, type ConversationKind, type ConversationNotice } from './seat-conversation';
import { SeatSignaling } from './seat-signaling';

const notices: Record<ConversationNotice, readonly [string, string]> = {
  'invalid-seat': ['Introduce otro asiento válido, por ejemplo 14B.', 'Enter another valid seat, such as 14B.'],
  'signal-unavailable': ['Se ha perdido la conexión de señalización.', 'The signalling connection was lost.'],
  'unavailable-peer': ['El otro asiento no está conectado.', 'The other seat is not connected.'],
  declined: ['El otro asiento ha rechazado la invitación.', 'The other seat declined the invitation.'],
  ended: ['La conversación ha terminado.', 'The conversation has ended.'],
  timeout: ['Ha vencido el tiempo de conexión.', 'The connection timed out.'],
  'media-error': ['No se pudo acceder al micrófono o a la cámara.', 'The microphone or camera is unavailable.'],
  'peer-error': ['No se pudo mantener la conexión entre los asientos.', 'The connection between the seats could not be maintained.'],
  'busy-channel': ['El envío se ha interrumpido. Vuelve a intentarlo.', 'The message could not be sent. Try again.'],
};

const statusLabels = {
  unavailable: ['Servicio no disponible', 'Service unavailable'],
  offline: ['Sin conexión', 'Offline'],
  linking: ['Conectando…', 'Connecting…'],
  ready: ['Disponible', 'Available'],
  replaced: ['Otro dispositivo usa este asiento', 'Another device is using this seat'],
} as const;

const kindLabels: Record<ConversationKind, readonly [string, string]> = {
  chat: ['Chat', 'Chat'],
  audio: ['Llamada de audio', 'Audio call'],
  video: ['Videollamada', 'Video call'],
};

@Component({
  selector: 'ife-connect',
  imports: [FormsModule, IfeIcon],
  providers: [SeatSignaling, SeatConversation],
  templateUrl: './connect.component.html',
  styleUrl: './connect.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectComponent {
  protected readonly preferences = inject(Preferences);
  protected readonly conversation = inject(SeatConversation);
  protected readonly preview = inject(SeatSignaling).preview;
  protected recipient = '';
  protected draft = '';

  protected text(es: string, en: string): string { return this.preferences.text(es, en); }
  protected kind(kind: ConversationKind): string { return this.text(...kindLabels[kind]); }
  protected status(): string {
    const status = this.conversation.signalingStatus();
    if (this.preview && status === 'ready') return this.text('Entre pestañas', 'Between tabs');
    const [es, en] = statusLabels[status];
    return this.text(es, en);
  }
  protected notice(value: ConversationNotice): string { return this.text(...notices[value]); }

  protected invite(kind: ConversationKind): void {
    this.draft = '';
    this.conversation.invite(this.recipient, kind);
  }

  protected leave(): void {
    this.draft = '';
    this.conversation.leave();
  }

  protected send(): void {
    if (this.conversation.sendMessage(this.draft)) this.draft = '';
  }
}
