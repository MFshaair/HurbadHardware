import { describe, it, expect } from 'vitest';
import { roleRank, hasStrongAmr, ROLE_RANK } from '@/lib/auth-rbac';

describe('auth-rbac', () => {
  it('orders roles CUSTOMER < STAFF < MANAGER < ADMIN', () => {
    expect(ROLE_RANK.CUSTOMER).toBeLessThan(ROLE_RANK.STAFF);
    expect(ROLE_RANK.STAFF).toBeLessThan(ROLE_RANK.MANAGER);
    expect(ROLE_RANK.MANAGER).toBeLessThan(ROLE_RANK.ADMIN);
    expect(roleRank(null)).toBe(-1);
    expect(roleRank('ADMIN')).toBe(3);
  });
  it('hasStrongAmr accepts email or oauth only', () => {
    expect(hasStrongAmr(['otp'])).toBe(false);
    expect(hasStrongAmr(['email'])).toBe(true);
    expect(hasStrongAmr(['oauth'])).toBe(true);
    expect(hasStrongAmr([])).toBe(false);
  });
});
