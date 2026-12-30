import { describe, it, expect } from 'vitest';
import { computePromotionStatus } from '@/features/pricing/promotions-admin';

const at = (s: string) => new Date(s);

describe('computePromotionStatus', () => {
  const window = { startsAt: at('2026-09-10T00:00:00Z'), endsAt: at('2026-09-20T00:00:00Z') };
  it('is SCHEDULED before the window and ENDED after it', () => {
    expect(computePromotionStatus({ ...window, status: 'SCHEDULED' }, at('2026-09-09T23:59:59Z'))).toBe(
      'SCHEDULED',
    );
    expect(computePromotionStatus({ ...window, status: 'ACTIVE' }, at('2026-09-20T00:00:00Z'))).toBe('ENDED');
  });
  it('is ACTIVE inside the window (start inclusive, end exclusive)', () => {
    expect(computePromotionStatus({ ...window, status: 'SCHEDULED' }, at('2026-09-10T00:00:00Z'))).toBe(
      'ACTIVE',
    );
    expect(computePromotionStatus({ ...window, status: 'SCHEDULED' }, at('2026-09-19T23:59:59Z'))).toBe(
      'ACTIVE',
    );
  });
  it('DISABLED always wins', () => {
    expect(computePromotionStatus({ ...window, status: 'DISABLED' }, at('2026-09-15T00:00:00Z'))).toBe(
      'DISABLED',
    );
  });
});
