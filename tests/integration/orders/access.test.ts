import { beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { truncateAll } from '../truncate';
import { createOrder, createUser } from '../../fixtures/factories';
import { assertOrderAccess, isOrderOwner } from '@/features/orders';

describe('assertOrderAccess (IDOR)', () => {
  beforeEach(truncateAll);

  it('allows the owning user, the matching guest token and STAFF+', async () => {
    const owner = await createUser();
    const userOrder = await createOrder({ status: 'PENDING_PAYMENT', userId: owner.id });
    const guestOrder = await createOrder({ status: 'PENDING_PAYMENT', cartToken: 'tok_guest' });
    expect(() => {
      assertOrderAccess(userOrder, { userId: owner.id, role: 'CUSTOMER', cartToken: 'other' });
    }).not.toThrow();
    expect(() => {
      assertOrderAccess(guestOrder, { userId: null, role: null, cartToken: 'tok_guest' });
    }).not.toThrow();
    expect(() => {
      assertOrderAccess(userOrder, { userId: null, role: 'STAFF', cartToken: 'x' });
    }).not.toThrow();
    expect(isOrderOwner(userOrder, { userId: owner.id, role: 'CUSTOMER', cartToken: 'x' })).toBe(true);
  });

  it('rejects another user, a wrong guest token and an anonymous caller with NOT_FOUND (never 403, to avoid leaking existence)', async () => {
    const owner = await createUser();
    const other = await createUser({ phone: '+252611111199' });
    const userOrder = await createOrder({ status: 'PENDING_PAYMENT', userId: owner.id });
    const guestOrder = await createOrder({ status: 'PENDING_PAYMENT', cartToken: 'tok_guest' });
    for (const [order, ctx] of [
      [userOrder, { userId: other.id, role: 'CUSTOMER' as const, cartToken: 'x' }],
      [userOrder, { userId: null, role: null, cartToken: 'tok_guest' }],
      [guestOrder, { userId: null, role: null, cartToken: 'tok_wrong' }],
      [guestOrder, { userId: other.id, role: 'CUSTOMER' as const, cartToken: 'x' }],
    ] as const) {
      const err = ((): unknown => {
        try {
          assertOrderAccess(order, ctx);
          return null;
        } catch (e) {
          return e;
        }
      })();
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('NOT_FOUND');
      expect((err as AppError).status).toBe(404);
    }
  });

  it('never treats an empty guest token as a match', async () => {
    const order = await createOrder({ status: 'PENDING_PAYMENT' });
    expect(() => {
      assertOrderAccess(order, { userId: null, role: null, cartToken: '' });
    }).toThrow(AppError);
  });
});
