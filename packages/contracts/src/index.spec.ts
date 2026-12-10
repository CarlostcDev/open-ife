import { describe, expect, it } from 'vitest';
import { orderRequestSchema } from './index.js';

describe('orderRequestSchema', () => {
  it('accepts a valid order', () => {
    expect(orderRequestSchema.safeParse({ flightId: 'OI318', seat: '14A', lines: [{ productId: 'bowl', quantity: 1 }], idempotencyKey: 'f0eeb874-9a8b-4a1b-9a4d-100000000001' }).success).toBe(true);
  });

  it('rejects malformed seats', () => {
    expect(orderRequestSchema.safeParse({ flightId: 'OI318', seat: 'seat', lines: [{ productId: 'bowl', quantity: 1 }], idempotencyKey: 'f0eeb874-9a8b-4a1b-9a4d-100000000001' }).success).toBe(false);
  });
});
