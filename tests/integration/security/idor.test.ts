// 11-security.md §11 checklist: "No IDOR: every order/address/review access checks ownership
// (tests exist for negative cases)."
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, createUser } from '../../fixtures/factories';
import { callAsUser, currentActor, expectDenied, installActorMocks } from './ctx';

installActorMocks();

const { getOrder, cancelMyOrder } = await import('@/features/orders/actions');
const { listAddresses, upsertAddress, deleteAddress, setDefaultAddress } =
  await import('@/features/users/actions');
const { toggleWishlist } = await import('@/features/wishlist/actions');
const { getWishlist } = await import('@/features/wishlist/queries');
const { voteReviewHelpful } = await import('@/features/reviews/actions');
const { adminTransitionOrder } = await import('@/features/orders/admin-actions');
const { adminAdjustStock } = await import('@/features/inventory/admin-actions');
const { adminSetUserRole } = await import('@/features/admin/settings-actions');
const { getAdminSession } = await import('@/lib/auth-rbac');

describe('IDOR negative cases (11 §11)', () => {
  let victim: Awaited<ReturnType<typeof createUser>>;
  let attacker: Awaited<ReturnType<typeof createUser>>;
  let staff: Awaited<ReturnType<typeof createUser>>;

  beforeEach(async () => {
    await truncateAll();
    victim = await createUser({ phone: '+252612345601' });
    attacker = await createUser({ phone: '+252612345602' });
    staff = await createUser({ email: 'staff-idor@hurbad.local', role: 'STAFF' });
  });

  describe('orders', () => {
    it('another signed-in user cannot read an order by number', async () => {
      const order = await createOrder({ status: 'CONFIRMED', userId: victim.id });
      const mine = await callAsUser({ userId: victim.id, role: 'CUSTOMER' }, getOrder, {
        orderNumber: order.orderNumber,
      });
      expect(mine.ok).toBe(true);

      const theirs = await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, getOrder, {
        orderNumber: order.orderNumber,
      });
      expectDenied(theirs, 'FORBIDDEN', 'ORDER_NOT_FOUND', 'NOT_FOUND');
    });

    it('a guest with a different cart token cannot read a guest order', async () => {
      const order = await createOrder({ status: 'CONFIRMED', userId: null, cartToken: 'guest-token-a' });
      const owner = await callAsUser({ userId: null, role: null, cartToken: 'guest-token-a' }, getOrder, {
        orderNumber: order.orderNumber,
      });
      expect(owner.ok).toBe(true);

      const other = await callAsUser({ userId: null, role: null, cartToken: 'guest-token-b' }, getOrder, {
        orderNumber: order.orderNumber,
      });
      expectDenied(other, 'FORBIDDEN', 'ORDER_NOT_FOUND', 'NOT_FOUND');
    });

    it('staff may read any order (11 §2 allows STAFF+)', async () => {
      const order = await createOrder({ status: 'CONFIRMED', userId: victim.id });
      const res = await callAsUser({ userId: staff.id, role: 'STAFF', amr: ['email'] }, getOrder, {
        orderNumber: order.orderNumber,
      });
      expect(res.ok).toBe(true);
    });

    it('another user cannot cancel an order and the order stays in its original state', async () => {
      const order = await createOrder({ status: 'PENDING_PAYMENT', userId: victim.id });
      const res = await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, cancelMyOrder, {
        orderNumber: order.orderNumber,
        reason: 'changed my mind',
      });
      expectDenied(res, 'FORBIDDEN', 'ORDER_NOT_FOUND', 'NOT_FOUND');
      const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.status).toBe('PENDING_PAYMENT');
    });

    it('the invoice route refuses a non-owner', async () => {
      const order = await createOrder({ status: 'DELIVERED', userId: victim.id, paid: true });
      const { GET } = await import('@/app/api/invoices/[orderId]/route');
      const run = (actorId: string | null) =>
        callAsUser({ userId: actorId, role: actorId ? 'CUSTOMER' : null }, async () => {
          const res = await GET(new Request(`http://localhost/api/invoices/${order.id}`), {
            params: Promise.resolve({ orderId: order.id }),
          });
          return res.status === 200
            ? ({ ok: true, data: res.status } as const)
            : ({ ok: false, error: { code: 'FORBIDDEN', message: 'invoice denied' } } as const);
        });
      expect((await run(victim.id)).ok).toBe(true);
      expect((await run(attacker.id)).ok).toBe(false);
    });
  });

  describe('addresses', () => {
    it('a user only sees their own addresses', async () => {
      await callAsUser({ userId: victim.id, role: 'CUSTOMER' }, upsertAddress, {
        fullName: 'Victim',
        phone: '+252612345601',
        country: 'SO',
        city: 'Mogadishu',
        street: 'Maka Al Mukarama',
        landmark: 'Near Peace Garden',
        isDefault: true,
      });
      const theirs = await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, listAddresses, {});
      expect(theirs.ok && theirs.data).toEqual([]);
    });

    it('a user cannot update, delete or default another user address', async () => {
      const created = await callAsUser({ userId: victim.id, role: 'CUSTOMER' }, upsertAddress, {
        fullName: 'Victim',
        phone: '+252612345601',
        country: 'SO',
        city: 'Mogadishu',
        street: 'Maka Al Mukarama',
        isDefault: true,
      });
      const addressId = created.ok ? created.data[0]!.id : '';
      expect(addressId).not.toBe('');

      expectDenied(
        await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, upsertAddress, {
          id: addressId,
          fullName: 'Attacker',
          phone: '+252612345602',
          country: 'SO',
          city: 'Mogadishu',
          street: 'Somewhere else',
          isDefault: true,
        }),
        'FORBIDDEN',
        'NOT_FOUND',
      );
      expectDenied(
        await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, deleteAddress, { id: addressId }),
        'FORBIDDEN',
        'NOT_FOUND',
      );
      expectDenied(
        await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, setDefaultAddress, { id: addressId }),
        'FORBIDDEN',
        'NOT_FOUND',
      );

      const row = await db.address.findUniqueOrThrow({ where: { id: addressId } });
      expect(row.fullName).toBe('Victim');
      expect(row.userId).toBe(victim.id);
    });
  });

  describe('reviews', () => {
    it('a helpful vote is recorded per voter and cannot be attributed to another user', async () => {
      const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
      const review = await db.review.create({
        data: {
          productId: product.id,
          userId: victim.id,
          rating: 5,
          body: 'Excellent phone, battery lasts two days without any trouble.',
          status: 'APPROVED',
          isVerifiedPurchase: true,
        },
      });
      const voted = await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, voteReviewHelpful, {
        reviewId: review.id,
      });
      expect(voted.ok).toBe(true);
      const votes = await db.reviewVote.findMany({ where: { reviewId: review.id } });
      expect(votes.map((v) => v.userId)).toEqual([attacker.id]);
    });

    it('a guest cannot vote on a review', async () => {
      const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
      const review = await db.review.create({
        data: {
          productId: product.id,
          userId: victim.id,
          rating: 4,
          body: 'Good value for the price paid.',
          status: 'APPROVED',
        },
      });
      expectDenied(
        await callAsUser({ userId: null, role: null }, voteReviewHelpful, { reviewId: review.id }),
        'UNAUTHENTICATED',
      );
    });
  });

  describe('wishlist', () => {
    it('wishlists are per user and never leak across users', async () => {
      const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
      const added = await callAsUser({ userId: victim.id, role: 'CUSTOMER' }, toggleWishlist, {
        productId: product.id,
      });
      expect(added.ok && added.data.inWishlist).toBe(true);

      currentActor.value = { userId: attacker.id, role: 'CUSTOMER' };
      const attackerList = await getWishlist();
      expect(attackerList).toEqual([]);

      // Toggling from the attacker must not remove the victim's row (A7).
      await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, toggleWishlist, { productId: product.id });
      const victimRows = await db.wishlistItem.findMany({ where: { userId: victim.id } });
      expect(victimRows).toHaveLength(1);
    });

    it('a guest cannot mutate the wishlist, and reads an empty list (A7: never stored for guests)', async () => {
      const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
      expectDenied(
        await callAsUser({ userId: null, role: null }, toggleWishlist, { productId: product.id }),
        'UNAUTHENTICATED',
      );
      currentActor.value = { userId: null, role: null };
      expect(await getWishlist()).toEqual([]);
    });
  });

  describe('admin actions', () => {
    it('a customer cannot reach the staff-gated admin order pages or mutate an order', async () => {
      const order = await createOrder({ status: 'CONFIRMED', userId: victim.id });
      // `getAdminOrder` (the query behind /admin/orders/[id]) takes no role check of its own —
      // every /admin page is gated up front by `getAdminSession()`, which is what actually stands
      // between a customer and any admin order read (not a separate per-order action).
      await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, async () => {
        await expect(getAdminSession()).rejects.toThrow('REDIRECT:/en/sign-in?next=/admin');
        return { ok: true, data: undefined } as const;
      });
      expectDenied(
        await callAsUser({ userId: attacker.id, role: 'CUSTOMER' }, adminTransitionOrder, {
          orderId: order.id,
          to: 'PROCESSING',
        }),
        'FORBIDDEN',
      );
      const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(after.status).toBe('CONFIRMED');
    });

    it('an OTP-only staff session is refused (ADR-003 strong amr)', async () => {
      await callAsUser({ userId: staff.id, role: 'STAFF', amr: ['otp'] }, async () => {
        await expect(getAdminSession()).rejects.toThrow('REDIRECT:/en/sign-in?next=/admin');
        return { ok: true, data: undefined } as const;
      });
    });

    it('staff cannot perform admin-only actions', async () => {
      expectDenied(
        await callAsUser({ userId: staff.id, role: 'STAFF', amr: ['email'] }, adminSetUserRole, {
          userId: attacker.id,
          role: 'ADMIN',
        }),
        'FORBIDDEN',
      );
      const unchanged = await db.user.findUniqueOrThrow({ where: { id: attacker.id } });
      expect(unchanged.role).toBe('CUSTOMER');
    });

    it('an unauthenticated caller cannot adjust stock', async () => {
      const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
      const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
      const warehouse = await db.warehouse.findFirstOrThrow({ where: { code: 'MGQ' } });
      expectDenied(
        await callAsUser({ userId: null, role: null }, adminAdjustStock, {
          variantId: variant.id,
          warehouseId: warehouse.id,
          delta: 1000,
          reason: 'RECEIVE',
        }),
        'UNAUTHENTICATED',
        'FORBIDDEN',
      );
      const level = await db.inventoryLevel.findFirstOrThrow({
        where: { variantId: variant.id, warehouseId: warehouse.id },
      });
      expect(level.onHand).toBe(5);
    });
  });
});
