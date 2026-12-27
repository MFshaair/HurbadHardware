import { describe, expect, it } from 'vitest';
import type { PaymentStatus } from '@prisma/client';
import {
  OPEN_PAYMENT_STATUSES,
  PAYMENT_TRANSITIONS,
  canTransitionPayment,
  isTerminalPaymentStatus,
} from '@/features/payments/state-machine';

describe('PAYMENT_TRANSITIONS (05 §3)', () => {
  it('matches the spec graph', () => {
    expect(PAYMENT_TRANSITIONS).toEqual({
      INITIATED: ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'],
      PENDING: ['SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED'],
      SUCCEEDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
      PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
      FAILED: [],
      EXPIRED: [],
      CANCELLED: [],
      REFUNDED: [],
    });
  });

  it('terminal statuses reject any further move except the refund path', () => {
    for (const s of ['FAILED', 'EXPIRED', 'CANCELLED', 'REFUNDED'] as PaymentStatus[]) {
      expect(isTerminalPaymentStatus(s)).toBe(true);
      expect(canTransitionPayment(s, 'SUCCEEDED')).toBe(false);
    }
    expect(isTerminalPaymentStatus('SUCCEEDED')).toBe(true); // terminal for provider results
    expect(canTransitionPayment('SUCCEEDED', 'REFUNDED')).toBe(true);
    expect(isTerminalPaymentStatus('PENDING')).toBe(false);
  });

  it('lists the two open statuses that the one-open-payment index covers', () => {
    expect(OPEN_PAYMENT_STATUSES).toEqual(['INITIATED', 'PENDING']);
  });
});
