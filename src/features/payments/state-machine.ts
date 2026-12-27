import type { PaymentStatus } from '@prisma/client';

/** 05 §3. INITIATED may jump straight to a terminal status when `initiate` returns one. */
export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  INITIATED: ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'],
  PENDING: ['SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED'],
  SUCCEEDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  FAILED: [],
  EXPIRED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export const OPEN_PAYMENT_STATUSES: readonly PaymentStatus[] = ['INITIATED', 'PENDING'];

/** "Terminal" means no provider result may change it any more; refunds are a separate path. */
export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return !OPEN_PAYMENT_STATUSES.includes(status);
}

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}
