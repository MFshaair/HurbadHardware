import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';
import { fakeMessages, resetFakeMessages } from '../../fakes/fake-channel';
import { findAbandonedCarts, runCartAbandonment } from '@/features/cart/abandonment';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function cart(opts: {
  hours: number;
  userId?: string;
  contactPhone?: string;
  contactEmail?: string;
  items?: number;
  reminded?: boolean;
}) {
  const product = await createProduct({ variants: [{ priceUsdCents: 1000, stock: 10 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const row = await db.cart.create({
    data: {
      token: `t_${Math.random().toString(36).slice(2)}`,
      userId: opts.userId ?? null,
      contactPhone: opts.contactPhone ?? null,
      contactEmail: opts.contactEmail ?? null,
      status: 'ACTIVE',
      lastActivityAt: hoursAgo(opts.hours),
      reminderSentAt: opts.reminded ? new Date() : null,
    },
  });
  // CartItem has a @@unique([cartId, variantId]): a single line of quantity N, not N lines of
  // quantity 1 against the same variant, gives the same itemCount total without violating it.
  if ((opts.items ?? 1) > 0) {
    await db.cartItem.create({
      data: { cartId: row.id, variantId: variant.id, quantity: opts.items ?? 1, unitPriceUsdCentsSeen: 1000 },
    });
  }
  return row;
}

describe('findAbandonedCarts', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('returns identified carts idle between 4 and 28 hours with items and no reminder yet', async () => {
    const user = await createUser({ name: 'Cabdi', phone: '+252612345678', whatsappOptIn: true });
    await cart({ hours: 6, userId: user.id });
    const found = await findAbandonedCarts();
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ userId: user.id, name: 'Cabdi', itemCount: 1 });
  });

  it('excludes too-recent, too-old, anonymous, empty, already-reminded and non-ACTIVE carts', async () => {
    await cart({ hours: 1, contactPhone: '+252612345001' }); // too recent
    await cart({ hours: 40, contactPhone: '+252612345002' }); // too old
    await cart({ hours: 6 }); // anonymous
    await cart({ hours: 6, contactPhone: '+252612345003', items: 0 }); // empty
    await cart({ hours: 6, contactPhone: '+252612345004', reminded: true });
    const converted = await cart({ hours: 6, contactPhone: '+252612345005' });
    await db.cart.update({ where: { id: converted.id }, data: { status: 'CONVERTED' } });
    expect(await findAbandonedCarts()).toHaveLength(0);
  });

  it('uses the captured contact and the cart owner name for guests', async () => {
    await cart({ hours: 5, contactEmail: 'guest@example.com' });
    const [found] = await findAbandonedCarts();
    expect(found).toMatchObject({ userId: null, email: 'guest@example.com', name: 'there' });
  });
});

describe('runCartAbandonment', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakeMessages();
  });

  it('sends one CART_ABANDONED message and stamps reminderSentAt so it never repeats', async () => {
    const user = await createUser({
      name: 'Cabdi',
      phone: '+252612345678',
      whatsappOptIn: true,
      locale: 'so',
    });
    const row = await cart({ hours: 6, userId: user.id, items: 2 });
    expect(await runCartAbandonment()).toEqual({ found: 1, sent: 1 });
    expect(fakeMessages()).toHaveLength(1);
    expect(fakeMessages()[0]).toMatchObject({
      templateKey: 'CART_ABANDONED',
      channel: 'WHATSAPP',
      locale: 'so',
    });
    expect(fakeMessages()[0]!.vars).toMatchObject({ name: 'Cabdi', itemCount: 2 });
    expect((await db.cart.findUniqueOrThrow({ where: { id: row.id } })).reminderSentAt).not.toBeNull();
    expect(
      await db.notificationLog.findUniqueOrThrow({ where: { dedupeKey: `CART_ABANDONED:${row.id}` } }),
    ).toBeTruthy();

    expect(await runCartAbandonment()).toEqual({ found: 0, sent: 0 });
    expect(fakeMessages()).toHaveLength(1);
  });

  it('skips a WhatsApp-only marketing send for a user who never opted in and has no email', async () => {
    const user = await createUser({
      name: 'Xasan',
      phone: '+252612345999',
      whatsappOptIn: false,
      smsOptIn: false,
      email: null,
    });
    await cart({ hours: 6, userId: user.id });
    expect(await runCartAbandonment()).toEqual({ found: 1, sent: 0 });
    expect(fakeMessages()).toHaveLength(0);
  });
});
