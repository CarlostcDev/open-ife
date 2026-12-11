import { createHash } from 'node:crypto';
import type {
  AssistanceRequest,
  AssistanceResult,
  AssistanceStatus,
  MenuItem,
  OrderRequest,
  OrderResult,
  OrderStatus,
} from '../../../packages/contracts/src/index.js';
import type { Principal } from '../auth.js';
import { HttpError } from '../errors.js';
import type { Key, Store } from '../storage/store.js';

export interface OperationRow<T> {
  readonly item: T;
  readonly fingerprint: string;
}

const orderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['accepted', 'cancelled'],
  accepted: ['fulfilled', 'cancelled'],
  fulfilled: [],
  cancelled: [],
};
const assistanceTransitions: Record<AssistanceStatus, readonly AssistanceStatus[]> = {
  open: ['acknowledged'],
  acknowledged: ['resolved'],
  resolved: [],
};

function requestFingerprint(principal: Principal, request: object): string {
  return createHash('sha256')
    .update(JSON.stringify([principal.subject, request]))
    .digest('hex');
}

function requireSeat(
  principal: Principal,
  request: { readonly seat: string; readonly flightId: string },
): void {
  if (principal.seat !== request.seat || principal.flightId !== request.flightId)
    throw new HttpError(403, 'SEAT_FORBIDDEN');
}

export class Operations {
  constructor(private readonly store: Store) {}

  async menu(all = false): Promise<readonly MenuItem[]> {
    return (await this.store.list<MenuItem>('CONTENT', 'MENU#'))
      .map((row) => row.value)
      .filter((item) => all || item.available);
  }

  async putMenu(item: MenuItem): Promise<void> {
    await this.store.put({ pk: 'CONTENT', sk: 'MENU#' + item.id }, item);
  }

  async list(
    flightId: string,
    seat?: string,
  ): Promise<{ orders: OrderResult[]; assistance: AssistanceResult[] }> {
    const [orders, assistance] = await Promise.all([
      this.store.list<OperationRow<OrderResult>>('FLIGHT#' + flightId, 'ORDER#'),
      this.store.list<OperationRow<AssistanceResult>>('FLIGHT#' + flightId, 'ASSISTANCE#'),
    ]);
    function visible<T extends { readonly seat: string; readonly createdAt: string }>(
      rows: readonly { readonly value: OperationRow<T> }[],
    ): T[] {
      return rows
        .map(({ value }) => value.item)
        .filter((item) => !seat || item.seat === seat)
        .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
    }
    return { orders: visible(orders), assistance: visible(assistance) };
  }

  async order(principal: Principal, request: OrderRequest): Promise<OrderResult> {
    requireSeat(principal, request);
    const key = { pk: 'FLIGHT#' + request.flightId, sk: 'ORDER#' + request.idempotencyKey };
    const fingerprint = requestFingerprint(principal, {
      ...request,
      lines: [...request.lines].sort((a, b) => a.productId.localeCompare(b.productId)),
    });
    const existing = await this.existing<OrderResult>(key, fingerprint);
    if (existing) return existing;
    const products = new Map((await this.menu()).map((item) => [item.id, item]));
    let cents = 0;
    const lines = request.lines.map((line) => {
      const product = products.get(line.productId);
      if (!product) throw new HttpError(422, 'PRODUCT_UNAVAILABLE');
      cents += Math.round(product.price * 100) * line.quantity;
      return { ...line, name: product.name, unitPrice: product.price };
    });
    return this.insert<OrderResult>(key, fingerprint, {
      id: request.idempotencyKey,
      flightId: request.flightId,
      seat: request.seat,
      status: 'pending',
      createdAt: new Date().toISOString(),
      lines,
      total: cents / 100,
    });
  }

  async assistance(principal: Principal, request: AssistanceRequest): Promise<AssistanceResult> {
    requireSeat(principal, request);
    const key = { pk: 'FLIGHT#' + request.flightId, sk: 'ASSISTANCE#' + request.idempotencyKey };
    const fingerprint = requestFingerprint(principal, request);
    return this.insert<AssistanceResult>(key, fingerprint, {
      id: request.idempotencyKey,
      flightId: request.flightId,
      seat: request.seat,
      status: 'open',
      createdAt: new Date().toISOString(),
      category: request.category,
    });
  }

  updateOrder(flightId: string, id: string, status: OrderStatus): Promise<OrderResult> {
    return this.transition(
      { pk: 'FLIGHT#' + flightId, sk: 'ORDER#' + id },
      status,
      orderTransitions,
    );
  }

  updateAssistance(
    flightId: string,
    id: string,
    status: AssistanceStatus,
  ): Promise<AssistanceResult> {
    return this.transition(
      { pk: 'FLIGHT#' + flightId, sk: 'ASSISTANCE#' + id },
      status,
      assistanceTransitions,
    );
  }

  private async existing<T>(key: Key, fingerprint: string): Promise<T | undefined> {
    const current = await this.store.get<OperationRow<T>>(key);
    if (current && current.value.fingerprint !== fingerprint)
      throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    return current?.value.item;
  }

  private async insert<T>(key: Key, fingerprint: string, item: T): Promise<T> {
    if (await this.store.put(key, { item, fingerprint }, null)) return item;
    const duplicate = await this.existing<T>(key, fingerprint);
    if (!duplicate) throw new HttpError(409, 'OPERATION_CONFLICT');
    return duplicate;
  }

  private async transition<S extends string, T extends { readonly status: S }>(
    key: Key,
    status: S,
    transitions: Record<S, readonly S[]>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await this.store.get<OperationRow<T>>(key);
      if (!current) throw new HttpError(404, 'OPERATION_NOT_FOUND');
      const item = current.value.item;
      if (item.status === status) return item;
      if (!transitions[item.status].includes(status))
        throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
      const next = { ...item, status };
      if (await this.store.put(key, { ...current.value, item: next }, current.revision))
        return next;
    }
    throw new HttpError(409, 'OPERATION_CONFLICT');
  }
}
