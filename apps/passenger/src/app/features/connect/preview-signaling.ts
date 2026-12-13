import { z } from 'zod';
import {
  seatSchema,
  signalEventSchema,
  type SignalEvent,
  type SignalRequest,
} from '../../../../../../packages/contracts/src/index';

const receiptSchema = z.object({
  type: z.literal('receipt'),
  from: seatSchema,
  to: seatSchema,
  sessionId: z.uuid(),
});
const previewEventSchema = z.union([signalEventSchema, receiptSchema]);
const receiptTimeout = 2400;

export class PreviewSignaling {
  private readonly name: string;
  private listener?: BroadcastChannel;
  private release?: () => void;
  private closed = false;
  private invitation?: { seat: string; sessionId: string; timeout: ReturnType<typeof setTimeout> };

  constructor(
    appPath: string,
    flightId: string,
    private readonly seat: string,
    private readonly receive: (event: SignalEvent) => void,
    private readonly unavailablePeer: () => void,
  ) {
    this.name = 'openife.preview.signaling:' + JSON.stringify([appPath, flightId]);
  }

  async open(): Promise<'ready' | 'replaced' | 'unavailable'> {
    if (typeof BroadcastChannel === 'undefined') return 'unavailable';
    const locks = navigator.locks;
    if (!locks) return this.listen();

    return new Promise((resolve) => {
      void locks
        .request(this.channelName(this.seat), { ifAvailable: true }, (lock) => {
          if (this.closed) {
            resolve('unavailable');
            return;
          }
          if (!lock) {
            resolve('replaced');
            return;
          }
          const status = this.listen();
          resolve(status);
          if (status !== 'ready') return;
          return new Promise<void>((release) => {
            this.release = release;
          });
        })
        .catch(() => resolve(this.listen()));
    });
  }

  send(request: SignalRequest): boolean {
    if (this.closed || !this.listener || !request.sessionId || request.to === this.seat)
      return false;
    const { to, sessionId, signal } = request;
    if (!this.post(to, { type: 'signal', from: this.seat, to, sessionId, signal })) return false;
    if (signal.type === 'invite') {
      this.clearInvitation();
      const timeout = setTimeout(() => {
        this.invitation = undefined;
        this.unavailablePeer();
      }, receiptTimeout);
      this.invitation = { seat: to, sessionId, timeout };
    } else if (signal.type === 'decline' || signal.type === 'hangup') {
      this.clearMatchingInvitation(to, sessionId);
    }
    return true;
  }

  close(): void {
    this.closed = true;
    this.clearInvitation();
    this.listener?.close();
    this.listener = undefined;
    this.release?.();
    this.release = undefined;
  }

  private listen(): 'ready' | 'unavailable' {
    if (this.closed) return 'unavailable';
    try {
      this.listener = new BroadcastChannel(this.channelName(this.seat));
      this.listener.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (this.closed) return;
        const parsed = previewEventSchema.safeParse(data);
        if (!parsed.success) return;
        const event = parsed.data;
        if (event.to !== this.seat || event.from === this.seat || !event.sessionId) return;
        this.clearMatchingInvitation(event.from, event.sessionId);
        if (event.type !== 'signal') return;
        if (event.signal.type === 'invite') {
          this.post(event.from, {
            type: 'receipt',
            from: this.seat,
            to: event.from,
            sessionId: event.sessionId,
          });
        }
        this.receive(event);
      };
      return 'ready';
    } catch {
      return 'unavailable';
    }
  }

  private post(seat: string, value: z.infer<typeof previewEventSchema>): boolean {
    let destination: BroadcastChannel | undefined;
    try {
      destination = new BroadcastChannel(this.channelName(seat));
      destination.postMessage(value);
      return true;
    } catch {
      return false;
    } finally {
      destination?.close();
    }
  }

  private channelName(seat: string): string {
    return this.name + ':' + seat;
  }

  private clearMatchingInvitation(seat: string, sessionId: string): void {
    if (this.invitation?.seat === seat && this.invitation.sessionId === sessionId) {
      this.clearInvitation();
    }
  }

  private clearInvitation(): void {
    clearTimeout(this.invitation?.timeout);
    this.invitation = undefined;
  }
}
