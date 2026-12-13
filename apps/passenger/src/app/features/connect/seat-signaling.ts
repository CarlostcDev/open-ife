import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Subject } from 'rxjs';
import { z } from 'zod';
import {
  realtimeTicketSchema,
  signalEventSchema,
  signalRequestSchema,
  type Identity,
  type PeerSignal,
  type RealtimeTicket,
} from '../../../../../../packages/contracts/src/index';
import { OpenIfeApi } from '../../../../../../packages/ui/src/api';
import { PreviewSignaling } from './preview-signaling';

const serverEventSchema = z.union([
  signalEventSchema,
  z.object({ type: z.literal('error'), code: z.string().max(80) }),
  z.object({ type: z.literal('pong') }),
]);

type ServerEvent = z.infer<typeof serverEventSchema>;
type SignalStatus = 'unavailable' | 'offline' | 'linking' | 'ready' | 'replaced';

@Injectable()
export class SeatSignaling {
  private readonly api = inject(OpenIfeApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly statusState = signal<SignalStatus>('linking');
  private readonly online = signal(navigator.onLine);
  private readonly eventSource = new Subject<ServerEvent>();
  private socket?: WebSocket;
  private previewChannel?: PreviewSignaling;
  private generation = 0;
  private attempts = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private openTimer?: ReturnType<typeof setTimeout>;
  private keepalive?: ReturnType<typeof setInterval>;
  private iceConfig: RealtimeTicket['iceServers'] = [];

  readonly status = this.statusState.asReadonly();
  readonly events = this.eventSource.asObservable();
  readonly preview = this.api.preview;

  constructor() {
    const lifetime = new AbortController();
    window.addEventListener('online', () => this.online.set(true), { signal: lifetime.signal });
    window.addEventListener('offline', () => this.online.set(false), { signal: lifetime.signal });
    effect(() => {
      const identity = this.api.identity();
      const online = this.preview || this.online();
      untracked(() => this.reset(identity, online));
    });
    this.destroyRef.onDestroy(() => {
      lifetime.abort();
      this.generation++;
      this.disconnect();
      this.eventSource.complete();
    });
  }

  restart(): void {
    this.reset(this.api.identity(), this.preview || this.online());
  }

  getIceServers(): RTCIceServer[] {
    return this.iceConfig;
  }

  send(to: string, sessionId: string, peerSignal: PeerSignal): boolean {
    const request = signalRequestSchema.safeParse({
      action: 'signal',
      to,
      sessionId,
      signal: peerSignal,
    });
    if (!request.success) return false;
    return this.preview
      ? (this.previewChannel?.send(request.data) ?? false)
      : this.sendPayload(request.data);
  }

  private reset(identity: Identity | null, online: boolean): void {
    const generation = ++this.generation;
    this.attempts = 0;
    this.disconnect();
    if (
      identity?.role !== 'passenger' ||
      !identity.seat ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      this.statusState.set('unavailable');
      return;
    }
    const config = this.api.config;
    if (config.mode === 'preview') {
      this.statusState.set('linking');
      const channel = new PreviewSignaling(
        new URL(document.baseURI).pathname,
        identity.flightId,
        identity.seat,
        (event) => this.eventSource.next(event),
        () => this.eventSource.next({ type: 'error', code: 'PEER_OFFLINE' }),
      );
      this.previewChannel = channel;
      void channel.open().then((status) => {
        if (generation === this.generation) this.statusState.set(status);
      });
      return;
    }
    if (!config.websocketUrl || typeof WebSocket === 'undefined') {
      this.statusState.set('unavailable');
      return;
    }
    if (!online) {
      this.statusState.set('offline');
      return;
    }
    this.statusState.set('linking');
    void this.open(generation, config.websocketUrl);
  }

  private async open(generation: number, endpoint: string): Promise<void> {
    try {
      const url = new URL(endpoint, location.origin);
      if (url.protocol === 'https:') url.protocol = 'wss:';
      if (url.protocol === 'http:') url.protocol = 'ws:';
      const allowedProtocol =
        url.protocol === 'wss:' || (this.api.demo() && url.protocol === 'ws:');
      if (!allowedProtocol || url.username || url.password) {
        this.statusState.set('unavailable');
        return;
      }

      const result = await this.api.post<unknown>('/realtime/tickets', {});
      if (generation !== this.generation) return;
      const ticket = realtimeTicketSchema.parse(result);
      this.iceConfig = ticket.iceServers;
      url.searchParams.set('ticket', ticket.ticket);
      const socket = new WebSocket(url);
      this.socket = socket;
      this.openTimer = setTimeout(() => socket.close(), 10000);
      this.bindSocket(socket, generation, endpoint);
    } catch (error) {
      if (generation !== this.generation) return;
      if (error instanceof Error && error.message === 'REALTIME_DISABLED') {
        this.statusState.set('unavailable');
        return;
      }
      this.schedule(generation, endpoint);
    }
  }

  private bindSocket(socket: WebSocket, generation: number, endpoint: string): void {
    let lastPong = Date.now();
    socket.onopen = () => {
      if (this.socket !== socket) return;
      clearTimeout(this.openTimer);
      this.attempts = 0;
      this.statusState.set('ready');
      lastPong = Date.now();
      this.keepalive = setInterval(() => {
        if (Date.now() - lastPong > 75000 || !this.sendPayload({ action: 'ping' })) socket.close();
      }, 25000);
    };
    socket.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (this.socket !== socket || typeof data !== 'string' || data.length > 32768) return;
      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        return;
      }
      const event = serverEventSchema.safeParse(payload);
      if (!event.success) return;
      if (event.data.type === 'pong') lastPong = Date.now();
      if (event.data.type === 'error' && event.data.code === 'SOCKET_SESSION_REPLACED') {
        this.generation++;
        this.disconnect();
        this.statusState.set('replaced');
      }
      this.eventSource.next(event.data);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.disconnect();
      this.schedule(generation, endpoint);
    };
  }

  private schedule(generation: number, endpoint: string): void {
    if (generation !== this.generation || !this.online()) return;
    this.statusState.set('linking');
    const delay = Math.min(1000 * 2 ** this.attempts, 20000);
    this.attempts = Math.min(this.attempts + 1, 5);
    this.reconnectTimer = setTimeout(() => {
      void this.open(generation, endpoint);
    }, delay);
  }

  private sendPayload(payload: unknown): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    try {
      this.socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private disconnect(): void {
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.openTimer);
    clearInterval(this.keepalive);
    this.previewChannel?.close();
    this.previewChannel = undefined;
    const socket = this.socket;
    this.socket = undefined;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
    }
  }
}
