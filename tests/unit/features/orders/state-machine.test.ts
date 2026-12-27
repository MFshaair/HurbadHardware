import { describe, expect, it } from 'vitest';
import type { OrderStatus } from '@prisma/client';
import {
  ORDER_TRANSITIONS,
  canTransition,
  isAllowedTransition,
  isCancellableByCustomer,
} from '@/features/orders/state-machine';

const ALL: OrderStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
  'PAYMENT_FAILED',
];
const order = (o: Partial<Parameters<typeof canTransition>[0]> = {}) => ({
  status: 'PENDING_PAYMENT' as OrderStatus,
  fulfilmentType: 'DELIVERY' as const,
  hasCodPayment: false,
  ...o,
});

describe('ORDER_TRANSITIONS (05 §1)', () => {
  it('matches the spec table exactly', () => {
    expect(ORDER_TRANSITIONS).toEqual({
      PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
      PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
      CONFIRMED: ['PROCESSING', 'CANCELLED', 'REFUNDED'],
      PROCESSING: ['SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'],
      SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'REFUNDED'],
      OUT_FOR_DELIVERY: ['DELIVERED', 'SHIPPED', 'REFUNDED'],
      DELIVERED: ['REFUNDED'],
      CANCELLED: [],
      REFUNDED: [],
    });
  });

  it('table-driven: every (from,to) pair outside the table is rejected for a system actor', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        const allowed = ORDER_TRANSITIONS[from].includes(to);
        expect(isAllowedTransition(from, to)).toBe(allowed);
        if (!allowed) {
          expect(canTransition(order({ status: from }), to, { kind: 'system' })).toEqual({
            ok: false,
            code: 'ORDER_INVALID_TRANSITION',
            reason: `${from} -> ${to}`,
          });
        }
      }
    }
  });
});

describe('canTransition — PICKUP rule', () => {
  const staff = { kind: 'staff' as const, userId: 'u1', role: 'STAFF' as const };
  it('PROCESSING -> DELIVERED only for PICKUP orders', () => {
    expect(
      canTransition(order({ status: 'PROCESSING', fulfilmentType: 'PICKUP' }), 'DELIVERED', staff),
    ).toEqual({
      ok: true,
    });
    expect(
      canTransition(order({ status: 'PROCESSING', fulfilmentType: 'DELIVERY' }), 'DELIVERED', staff),
    ).toEqual({
      ok: false,
      code: 'ORDER_INVALID_TRANSITION',
      reason: 'PROCESSING -> DELIVERED requires fulfilmentType PICKUP',
    });
  });
  it('SHIPPED -> DELIVERED is allowed for a DELIVERY order', () => {
    expect(canTransition(order({ status: 'SHIPPED' }), 'DELIVERED', staff)).toEqual({ ok: true });
  });
});

describe('canTransition — role matrix (05 §1)', () => {
  const staff = { kind: 'staff' as const, userId: 'u', role: 'STAFF' as const };
  const manager = { kind: 'staff' as const, userId: 'u', role: 'MANAGER' as const };
  const owner = { kind: 'customer' as const, isOwner: true };
  const stranger = { kind: 'customer' as const, isOwner: false };

  it('customers may cancel their own order only while PENDING_PAYMENT, PAYMENT_FAILED or CONFIRMED', () => {
    for (const s of ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED'] as OrderStatus[]) {
      expect(canTransition(order({ status: s }), 'CANCELLED', owner)).toEqual({ ok: true });
      expect(canTransition(order({ status: s }), 'CANCELLED', stranger)).toEqual({
        ok: false,
        code: 'FORBIDDEN',
        reason: 'not the order owner',
      });
    }
    expect(canTransition(order({ status: 'PROCESSING' }), 'CANCELLED', owner)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'customer may not cancel from PROCESSING',
    });
    expect(isCancellableByCustomer('PROCESSING')).toBe(false);
    expect(isCancellableByCustomer('CONFIRMED')).toBe(true);
  });

  it('staff may cancel any pre-shipped order but not a SHIPPED one', () => {
    expect(canTransition(order({ status: 'PROCESSING' }), 'CANCELLED', staff)).toEqual({ ok: true });
    expect(canTransition(order({ status: 'SHIPPED' }), 'CANCELLED', staff)).toEqual({
      ok: false,
      code: 'ORDER_INVALID_TRANSITION',
      reason: 'SHIPPED -> CANCELLED',
    });
  });

  it('to CONFIRMED: system always; staff only for a COD order; customer never', () => {
    expect(canTransition(order(), 'CONFIRMED', { kind: 'system' })).toEqual({ ok: true });
    expect(canTransition(order({ hasCodPayment: true }), 'CONFIRMED', staff)).toEqual({ ok: true });
    expect(canTransition(order({ hasCodPayment: false }), 'CONFIRMED', staff)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'staff may only confirm COD orders',
    });
    expect(canTransition(order(), 'CONFIRMED', owner)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'customers may not confirm orders',
    });
  });

  it('to PAYMENT_FAILED is system-only; PAYMENT_FAILED -> PENDING_PAYMENT is customer or system', () => {
    expect(canTransition(order(), 'PAYMENT_FAILED', { kind: 'system' })).toEqual({ ok: true });
    expect(canTransition(order(), 'PAYMENT_FAILED', staff)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'only the system may fail a payment',
    });
    expect(canTransition(order({ status: 'PAYMENT_FAILED' }), 'PENDING_PAYMENT', owner)).toEqual({
      ok: true,
    });
    expect(canTransition(order({ status: 'PAYMENT_FAILED' }), 'PENDING_PAYMENT', staff)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'only the customer or the system may retry payment',
    });
  });

  it('fulfilment transitions are staff+ only', () => {
    expect(canTransition(order({ status: 'CONFIRMED' }), 'PROCESSING', staff)).toEqual({ ok: true });
    expect(canTransition(order({ status: 'CONFIRMED' }), 'PROCESSING', owner)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'staff role required',
    });
    expect(canTransition(order({ status: 'CONFIRMED' }), 'PROCESSING', { kind: 'system' })).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'staff role required',
    });
  });

  it('to REFUNDED requires MANAGER+ or the system', () => {
    expect(canTransition(order({ status: 'DELIVERED' }), 'REFUNDED', manager)).toEqual({ ok: true });
    expect(canTransition(order({ status: 'DELIVERED' }), 'REFUNDED', staff)).toEqual({
      ok: false,
      code: 'FORBIDDEN',
      reason: 'manager role required',
    });
    expect(canTransition(order({ status: 'DELIVERED' }), 'REFUNDED', { kind: 'system' })).toEqual({
      ok: true,
    });
  });
});
