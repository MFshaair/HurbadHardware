import { describe, it, expect } from 'vitest';
import { Prisma } from '@prisma/client';
import { serializeForAudit, statusChange } from '@/features/admin/audit';

describe('serializeForAudit', () => {
  it('converts dates and decimals, strips secrets, keeps cost and contact', () => {
    const out = serializeForAudit({
      id: 'x',
      createdAt: new Date('2026-09-10T00:00:00Z'),
      ratingAvg: new Prisma.Decimal('4.5'),
      costUsdCents: 100,
      sessionVersion: 3,
      rawInitResponse: { k: 1 },
      email: 'a@b.c',
      phone: '+252',
    });
    expect(out).toEqual({
      id: 'x',
      createdAt: '2026-09-10T00:00:00.000Z',
      ratingAvg: '4.5',
      costUsdCents: 100,
      email: 'a@b.c',
      phone: '+252',
    });
  });
  it('statusChange shape', () => {
    expect(statusChange('CONFIRMED', 'PROCESSING')).toEqual({
      from: 'CONFIRMED',
      to: 'PROCESSING',
      note: null,
    });
  });
});
