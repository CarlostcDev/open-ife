import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { z } from 'zod';
import {
  seatSchema,
  type PeerSignal,
  type SignalEvent,
} from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { SeatSignaling } from './seat-signaling';

export type ConversationKind = 'chat' | 'audio' | 'video';
type Phase = 'incoming' | 'outgoing' | 'negotiating' | 'connected';
export type ConversationNotice = 'invalid-seat' | 'signal-unavailable' | 'unavailable-peer' | 'declined' | 'ended'
  | 'timeout' | 'media-error' | 'peer-error' | 'busy-channel';

interface Conversation {
  readonly id: string;
  readonly seat: string;
  readonly kind: ConversationKind;
  readonly direction: 'incoming' | 'outgoing';
  readonly phase: Phase;
}

interface ChatEntry {
  readonly id: string;
  readonly text: string;
  readonly outgoing: boolean;
}

const peerChatSchema = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(500),
});

const channelLabel = 'openife-chat';

@Injectable()
export class SeatConversation {
  private readonly api = inject(OpenIfeApi);
  private readonly signaling = inject(SeatSignaling);
  private readonly destroyRef = inject(DestroyRef);
  private readonly current = signal<Conversation | null>(null);
  private readonly transcript = signal<readonly ChatEntry[]>([]);
  private readonly noticeState = signal<ConversationNotice | null>(null);
  private readonly local = signal<MediaStream | null>(null);
  private readonly remote = signal<MediaStream | null>(null);
  private readonly channelReady = signal(false);
  private readonly mute = signal(false);
  private negotiation = Promise.resolve();
  private peer?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private timeout?: ReturnType<typeof setTimeout>;
  private disconnectTimeout?: ReturnType<typeof setTimeout>;
  private candidates: RTCIceCandidateInit[] = [];

  readonly active = this.current.asReadonly();
  readonly messages = this.transcript.asReadonly();
  readonly notice = this.noticeState.asReadonly();
  readonly localMedia = this.local.asReadonly();
  readonly remoteMedia = this.remote.asReadonly();
  readonly muted = this.mute.asReadonly();
  readonly signalingStatus = this.signaling.status;
  readonly ownSeat = computed(() => this.api.identity()?.seat);
  readonly canSend = computed(() => this.channelReady() && this.current()?.phase === 'connected');

  constructor() {
    const subscription = this.signaling.events.subscribe((event) => {
      if (event.type === 'signal') this.receive(event);
      if (event.type === 'error') this.onSignalError(event.code);
    });
    const lifetime = new AbortController();
    window.addEventListener('pagehide', () => this.leave(), { signal: lifetime.signal });
    effect(() => {
      const state = this.signaling.status();
      untracked(() => {
        const active = this.current();
        if (active && state !== 'ready' && (active.phase !== 'connected' || state === 'replaced')) {
          this.finish('signal-unavailable');
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      lifetime.abort();
      this.leave();
      subscription.unsubscribe();
    });
  }

  invite(value: string, kind: ConversationKind): void {
    if (this.current()) return;
    const to = seatSchema.safeParse(value.trim().toUpperCase());
    if (!to.success || to.data === this.ownSeat()) {
      this.noticeState.set('invalid-seat');
      return;
    }

    const id = crypto.randomUUID();
    const conversation: Conversation = { id, seat: to.data, kind, direction: 'outgoing', phase: 'outgoing' };
    if (!this.send(conversation, { type: 'invite', kind })) {
      this.noticeState.set('signal-unavailable');
      return;
    }
    this.noticeState.set(null);
    this.current.set(conversation);
    this.startTimeout(conversation);
  }

  async accept(): Promise<void> {
    const conversation = this.current();
    if (conversation?.phase !== 'incoming') return;
    this.setPhase(conversation, 'negotiating');
    this.startTimeout(conversation);
    if (!await this.preparePeer(conversation)) return;
    if (!this.send(conversation, { type: 'accept', kind: conversation.kind })) this.fail(conversation, 'signal-unavailable');
  }

  decline(): void {
    const conversation = this.current();
    if (conversation?.phase !== 'incoming') return;
    this.send(conversation, { type: 'decline' });
    this.finish(null);
  }

  leave(): void {
    const conversation = this.current();
    if (!conversation) return;
    this.send(conversation, { type: conversation.phase === 'incoming' ? 'decline' : 'hangup' });
    this.finish(null);
  }

  reconnect(): void { this.signaling.restart(); }

  toggleMute(): void {
    const tracks = this.local()?.getAudioTracks();
    if (!tracks?.length) return;
    const enabled = this.mute();
    for (const track of tracks) track.enabled = enabled;
    this.mute.set(!enabled);
  }

  sendMessage(value: string): boolean {
    const text = value.trim();
    if (!this.canSend() || !text || text.length > 500) return false;
    const channel = this.channel;
    if (!channel || channel.bufferedAmount > 64000) {
      this.noticeState.set('busy-channel');
      return false;
    }
    const message = { id: crypto.randomUUID(), text };
    try { channel.send(JSON.stringify(message)); } catch {
      this.noticeState.set('busy-channel');
      return false;
    }
    this.append({ ...message, outgoing: true });
    this.noticeState.set(null);
    return true;
  }

  private receive(event: SignalEvent): void {
    const ownSeat = this.ownSeat();
    if (!ownSeat || event.to !== ownSeat || event.from === ownSeat || !event.sessionId) return;
    if (event.signal.type === 'invite' && event.signal.kind) {
      this.receiveInvite(event.from, event.sessionId, event.signal.kind, ownSeat);
      return;
    }

    const conversation = this.current();
    if (!conversation || conversation.seat !== event.from || conversation.id !== event.sessionId) return;
    switch (event.signal.type) {
      case 'accept':
        if (conversation.phase === 'outgoing' && event.signal.kind === conversation.kind) {
          this.setPhase(conversation, 'negotiating');
          this.startTimeout(conversation);
          void this.makeOffer(conversation);
        }
        break;
      case 'decline':
        if (conversation.phase === 'outgoing') this.finish('declined');
        break;
      case 'hangup':
        this.finish('ended');
        break;
      case 'offer':
      case 'answer':
      case 'ice':
        if (conversation.phase === 'negotiating' || conversation.phase === 'connected') {
          const peerSignal = event.signal;
          this.negotiation = this.negotiation
            .then(() => this.applySignal(conversation, peerSignal))
            .catch(() => this.fail(conversation, 'peer-error'));
        }
    }
  }

  private receiveInvite(seat: string, id: string, kind: ConversationKind, ownSeat: string): void {
    const active = this.current();
    if (active?.id === id) return;
    const conversation: Conversation = { id, seat, kind, direction: 'incoming', phase: 'incoming' };
    if (active) {
      const chooseIncoming = active.phase === 'outgoing' && active.seat === seat && ownSeat > seat;
      if (!chooseIncoming) {
        this.send(conversation, { type: 'decline' });
        return;
      }
      this.send(active, { type: 'hangup' });
      this.finish(null);
    }
    this.noticeState.set(null);
    this.current.set(conversation);
    this.startTimeout(conversation);
  }

  private async preparePeer(conversation: Conversation): Promise<RTCPeerConnection | null> {
    let media: MediaStream | null = null;
    if (conversation.kind !== 'chat') {
      try {
        media = await navigator.mediaDevices.getUserMedia({ audio: true, video: conversation.kind === 'video' });
      } catch {
        this.fail(conversation, 'media-error');
        return null;
      }
    }
    if (!this.isCurrent(conversation)) {
      media?.getTracks().forEach((track) => track.stop());
      return null;
    }

    this.local.set(media);
    try {
      const peer = new RTCPeerConnection({ iceServers: this.signaling.getIceServers() });
      this.peer = peer;
      this.bindPeer(conversation, peer);
      if (media) for (const track of media.getTracks()) peer.addTrack(track, media);
      return peer;
    } catch {
      this.fail(conversation, 'peer-error');
      return null;
    }
  }

  private bindPeer(conversation: Conversation, peer: RTCPeerConnection): void {
    peer.onicecandidate = ({ candidate }) => {
      if (candidate && this.isCurrent(conversation)) {
        this.send(conversation, { type: 'ice', candidate: { ...candidate.toJSON(), candidate: candidate.candidate } });
      }
    };
    peer.ontrack = ({ track, streams }) => {
      if (!this.isCurrent(conversation) || conversation.kind === 'chat') return;
      const remote = streams[0] ?? this.remote() ?? new MediaStream();
      if (!remote.getTrackById(track.id)) remote.addTrack(track);
      this.remote.set(remote);
    };
    peer.ondatachannel = ({ channel }) => {
      if (!this.isCurrent(conversation) || channel.label !== channelLabel || this.channel) channel.close();
      else this.bindChannel(conversation, channel);
    };
    peer.onconnectionstatechange = () => {
      if (!this.isCurrent(conversation)) return;
      if (peer.connectionState === 'connected') {
        clearTimeout(this.disconnectTimeout);
        if (conversation.kind !== 'chat') this.connected(conversation);
      }
      if (peer.connectionState === 'failed') this.fail(conversation, 'peer-error');
      if (peer.connectionState === 'disconnected') {
        clearTimeout(this.disconnectTimeout);
        this.disconnectTimeout = setTimeout(() => this.fail(conversation, 'peer-error'), 10000);
      }
    };
  }

  private async makeOffer(conversation: Conversation): Promise<void> {
    const peer = await this.preparePeer(conversation);
    if (!peer || !this.isCurrent(conversation)) return;
    try {
      this.bindChannel(conversation, peer.createDataChannel(channelLabel));
      await peer.setLocalDescription(await peer.createOffer());
      this.publishDescription(conversation, peer, 'offer');
    } catch { this.fail(conversation, 'peer-error'); }
  }

  private async applySignal(conversation: Conversation, signal: PeerSignal): Promise<void> {
    if (!this.isCurrent(conversation)) return;
    const peer = this.peer;
    if (signal.type === 'ice') {
      if (peer?.remoteDescription) await peer.addIceCandidate(signal.candidate);
      else if (this.candidates.length < 100) this.candidates.push(signal.candidate);
      return;
    }
    if (!peer || (signal.type !== 'offer' && signal.type !== 'answer')) return;
    if ((signal.type === 'offer') !== (conversation.direction === 'incoming')) return;
    if (peer.remoteDescription) return;

    await peer.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
    if (!this.isCurrent(conversation)) return;
    const candidates = this.candidates;
    this.candidates = [];
    for (const candidate of candidates) await peer.addIceCandidate(candidate);
    if (signal.type === 'offer') {
      await peer.setLocalDescription(await peer.createAnswer());
      this.publishDescription(conversation, peer, 'answer');
    }
  }

  private publishDescription(conversation: Conversation, peer: RTCPeerConnection, type: 'offer' | 'answer'): void {
    if (!this.isCurrent(conversation)) return;
    const sdp = peer.localDescription?.sdp;
    if (!sdp || !this.send(conversation, { type, sdp })) this.fail(conversation, 'signal-unavailable');
  }

  private bindChannel(conversation: Conversation, channel: RTCDataChannel): void {
    this.channel = channel;
    const opened = (): void => {
      if (!this.isCurrent(conversation)) return;
      this.channelReady.set(true);
      this.connected(conversation);
    };
    channel.onopen = opened;
    if (channel.readyState === 'open') opened();
    channel.onclose = () => {
      if (!this.isCurrent(conversation)) return;
      this.channelReady.set(false);
      if (conversation.kind === 'chat') this.finish('ended');
    };
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!this.isCurrent(conversation) || typeof data !== 'string' || data.length > 4096) return;
      let payload: unknown;
      try { payload = JSON.parse(data); } catch { return; }
      const message = peerChatSchema.safeParse(payload);
      if (message.success) this.append({ ...message.data, outgoing: false });
    };
  }

  private append(message: ChatEntry): void {
    this.transcript.update((items) => items.some((item) => item.id === message.id) ? items : [...items.slice(-99), message]);
  }

  private send(conversation: Conversation, payload: PeerSignal): boolean {
    return this.signaling.send(conversation.seat, conversation.id, payload);
  }

  private isCurrent(conversation: Conversation): boolean { return this.current()?.id === conversation.id; }

  private setPhase(conversation: Conversation, phase: Phase): void {
    if (this.isCurrent(conversation)) this.current.set({ ...conversation, phase });
  }

  private connected(conversation: Conversation): void {
    clearTimeout(this.timeout);
    this.setPhase(conversation, 'connected');
  }

  private startTimeout(conversation: Conversation): void {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.fail(conversation, 'timeout'), 45000);
  }

  private onSignalError(code: string): void {
    const active = this.current();
    if (code === 'SOCKET_SESSION_REPLACED') this.finish('signal-unavailable');
    if (active?.phase !== 'connected' && code === 'PEER_OFFLINE') this.finish('unavailable-peer');
  }

  private fail(conversation: Conversation, notice: ConversationNotice): void {
    if (!this.isCurrent(conversation)) return;
    this.send(conversation, { type: 'hangup' });
    this.finish(notice);
  }

  private finish(notice: ConversationNotice | null): void {
    this.current.set(null);
    this.noticeState.set(notice);
    this.transcript.set([]);
    this.channelReady.set(false);
    this.mute.set(false);
    clearTimeout(this.timeout);
    clearTimeout(this.disconnectTimeout);
    this.channel?.close();
    this.channel = undefined;
    this.peer?.close();
    this.peer = undefined;
    this.local()?.getTracks().forEach((track) => track.stop());
    this.local.set(null);
    this.remote.set(null);
    this.candidates = [];
    this.negotiation = Promise.resolve();
  }
}
