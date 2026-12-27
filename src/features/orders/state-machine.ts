import type { FulfilmentType, OrderStatus, Role } from '@prisma/client';

/** 05 §1 — the only allowed status graph. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED', 'REFUNDED'],
  PROCESSING: ['SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'REFUNDED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'SHIPPED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  CANCELLED: [],
  REFUNDED: [],
};

export const PRE_SHIPPED_STATUSES: readonly OrderStatus[] = [
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PROCESSING',
];
const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED'];
const FULFILMENT_TARGETS: readonly OrderStatus[] = ['PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const ROLE_ORDER: Record<Role, number> = { CUSTOMER: 0, STAFF: 1, MANAGER: 2, ADMIN: 3 };

export type Actor =
  { kind: 'system' } | { kind: 'customer'; isOwner: boolean } | { kind: 'staff'; userId: string; role: Role };

export interface TransitionableOrder {
  status: OrderStatus;
  fulfilmentType: FulfilmentType;
  /** true when the order's payment uses method COD — staff may confirm those manually (05 §1 matrix). */
  hasCodPayment: boolean;
}

export type TransitionCheck =
  { ok: true } | { ok: false; code: 'ORDER_INVALID_TRANSITION' | 'FORBIDDEN'; reason: string };

const invalid = (from: OrderStatus, to: OrderStatus): TransitionCheck => ({
  ok: false,
  code: 'ORDER_INVALID_TRANSITION',
  reason: `${from} -> ${to}`,
});
const forbidden = (reason: string): TransitionCheck => ({ ok: false, code: 'FORBIDDEN', reason });

export function isAllowedTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isCancellableByCustomer(status: OrderStatus): boolean {
  return CUSTOMER_CANCELLABLE.includes(status);
}

export function canTransition(order: TransitionableOrder, to: OrderStatus, actor: Actor): TransitionCheck {
  const from = order.status;
  if (!isAllowedTransition(from, to)) return invalid(from, to);

  // Graph-level rule that depends on the order rather than the actor.
  if (from === 'PROCESSING' && to === 'DELIVERED' && order.fulfilmentType !== 'PICKUP') {
    return {
      ok: false,
      code: 'ORDER_INVALID_TRANSITION',
      reason: 'PROCESSING -> DELIVERED requires fulfilmentType PICKUP',
    };
  }

  const isStaff = actor.kind === 'staff';
  const roleRank = isStaff ? ROLE_ORDER[actor.role] : 0;

  switch (to) {
    case 'CONFIRMED':
      if (actor.kind === 'system') return { ok: true };
      if (actor.kind === 'customer') return forbidden('customers may not confirm orders');
      if (roleRank < ROLE_ORDER.STAFF) return forbidden('staff role required');
      return order.hasCodPayment ? { ok: true } : forbidden('staff may only confirm COD orders');

    case 'PAYMENT_FAILED':
      return actor.kind === 'system' ? { ok: true } : forbidden('only the system may fail a payment');

    case 'PENDING_PAYMENT':
      if (actor.kind === 'system') return { ok: true };
      if (actor.kind === 'customer') return actor.isOwner ? { ok: true } : forbidden('not the order owner');
      return forbidden('only the customer or the system may retry payment');

    case 'CANCELLED':
      if (actor.kind === 'system') return { ok: true };
      if (actor.kind === 'customer') {
        if (!actor.isOwner) return forbidden('not the order owner');
        return isCancellableByCustomer(from)
          ? { ok: true }
          : forbidden(`customer may not cancel from ${from}`);
      }
      if (roleRank < ROLE_ORDER.STAFF) return forbidden('staff role required');
      return PRE_SHIPPED_STATUSES.includes(from) ? { ok: true } : invalid(from, to);

    case 'REFUNDED':
      if (actor.kind === 'system') return { ok: true };
      if (actor.kind === 'customer') return forbidden('customers may not refund orders');
      return roleRank >= ROLE_ORDER.MANAGER ? { ok: true } : forbidden('manager role required');

    default:
      if (!FULFILMENT_TARGETS.includes(to)) return invalid(from, to);
      return isStaff && roleRank >= ROLE_ORDER.STAFF ? { ok: true } : forbidden('staff role required');
  }
}
