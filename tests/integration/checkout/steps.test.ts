import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser, warehouseByCode } from '../../fixtures/factories';
import { saveContact, saveDelivery, savePayment } from '@/features/checkout';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

const ctx = (over: Record<string, unknown> = {}) =>
  ({
    userId: null,
    cartToken: 'tok_s',
    locale: 'en' as const,
    currency: 'USD' as const,
    country: 'SO' as const,
    ...over,
  }) as Parameters<typeof saveContact>[0];

async function seedCart(token = 'tok_s', userId: string | null = null) {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  return db.cart.create({
    data: {
      token,
      userId,
      currency: 'USD',
      items: { create: [{ variantId: variant.id, quantity: 1, unitPriceUsdCentsSeen: 100_000 }] },
    },
  });
}

const ADDRESS = {
  fullName: 'Cali Xasan',
  phone: '+252612345678',
  country: 'SO' as const,
  city: 'Mogadishu',
  district: 'Hodan',
  street: null,
  landmark: 'Near the market',
  directions: null,
};

describe('saveContact', () => {
  beforeEach(truncateAll);

  it('stores the contact, mirrors it onto the cart for abandonment and moves to step 2', async () => {
    const cart = await seedCart();
    const state = await saveContact(ctx(), {
      name: 'Cali Xasan',
      phone: '+252612345678',
      email: 'cali@example.com',
      whatsappOptIn: true,
    });
    expect(state.session).toMatchObject({
      step: 2,
      contactName: 'Cali Xasan',
      contactPhone: '+252612345678',
      contactEmail: 'cali@example.com',
      whatsappOptIn: true,
    });
    const after = await db.cart.findUniqueOrThrow({ where: { id: cart.id } });
    expect(after.contactPhone).toBe('+252612345678');
    expect(after.contactEmail).toBe('cali@example.com');
  });

  it('persists the opt-out and updates the signed-in user preference', async () => {
    const user = await createUser({ whatsappOptIn: true });
    await seedCart('tok_u', user.id);
    const state = await saveContact(ctx({ cartToken: 'tok_u', userId: user.id }), {
      name: 'Hodan',
      phone: '+252612345600',
      whatsappOptIn: false,
    });
    expect(state.session.whatsappOptIn).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).whatsappOptIn).toBe(false);
  });

  it('never moves the step backwards', async () => {
    const cart = await seedCart();
    await db.checkoutSession.create({ data: { cartId: cart.id, step: 3 } });
    const state = await saveContact(ctx(), { name: 'Cali', phone: '+252612345678', whatsappOptIn: true });
    expect(state.session.step).toBe(3);
  });
});

describe('saveDelivery', () => {
  beforeEach(truncateAll);

  it('resolves the zone from the city, snapshots the address and moves to step 3', async () => {
    await seedCart();
    const zone = await db.deliveryZone.findFirstOrThrow({ where: { country: 'SO', city: 'Mogadishu' } });
    const state = await saveDelivery(ctx(), { fulfilmentType: 'DELIVERY', address: ADDRESS });
    expect(state.session).toMatchObject({ step: 3, fulfilmentType: 'DELIVERY', deliveryZoneId: zone.id });
    expect(state.session.address).toMatchObject({ city: 'Mogadishu', landmark: 'Near the market' });
    expect(state.cart.totals.shipping).not.toBeNull();
  });

  it('rejects a city with no active zone', async () => {
    await seedCart();
    await expect(
      saveDelivery(ctx(), { fulfilmentType: 'DELIVERY', address: { ...ADDRESS, city: 'Baidoa' } }),
    ).rejects.toMatchObject({ code: 'DELIVERY_ZONE_UNAVAILABLE' });
  });

  it('accepts a saved address that belongs to the caller and refuses one that does not', async () => {
    const owner = await createUser();
    const other = await createUser({ phone: '+252611000099' });
    await seedCart('tok_o', owner.id);
    const mine = await db.address.create({ data: { ...ADDRESS, userId: owner.id } });
    const theirs = await db.address.create({ data: { ...ADDRESS, userId: other.id } });
    const state = await saveDelivery(ctx({ cartToken: 'tok_o', userId: owner.id }), {
      fulfilmentType: 'DELIVERY',
      addressId: mine.id,
    });
    expect(state.session.address?.fullName).toBe('Cali Xasan');
    await expect(
      saveDelivery(ctx({ cartToken: 'tok_o', userId: owner.id }), {
        fulfilmentType: 'DELIVERY',
        addressId: theirs.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('saves a new address to the address book when asked', async () => {
    const user = await createUser();
    await seedCart('tok_sav', user.id);
    await saveDelivery(ctx({ cartToken: 'tok_sav', userId: user.id }), {
      fulfilmentType: 'DELIVERY',
      address: { ...ADDRESS, saveToAddressBook: true },
    });
    expect(await db.address.count({ where: { userId: user.id } })).toBe(1);
  });

  it('pickup clears the zone, zeroes shipping and offers COD', async () => {
    await seedCart();
    const mgq = await warehouseByCode('MGQ');
    const state = await saveDelivery(ctx(), { fulfilmentType: 'PICKUP', pickupWarehouseId: mgq.id });
    expect(state.session).toMatchObject({
      step: 3,
      fulfilmentType: 'PICKUP',
      pickupWarehouseId: mgq.id,
      deliveryZoneId: null,
      address: null,
    });
    expect(state.cart.totals.shipping?.amount ?? 0).toBe(0);
    expect(state.paymentMethods.map((m) => m.method)).toContain('COD');
  });

  it('rejects a warehouse that is not a pickup location or is in another country', async () => {
    await seedCart();
    const nbo = await warehouseByCode('NBO');
    const add = await warehouseByCode('ADD');
    await expect(
      saveDelivery(ctx(), { fulfilmentType: 'PICKUP', pickupWarehouseId: nbo.id }),
    ).rejects.toMatchObject({ code: 'PICKUP_UNAVAILABLE' });
    await expect(
      saveDelivery(ctx(), { fulfilmentType: 'PICKUP', pickupWarehouseId: add.id }),
    ).rejects.toMatchObject({ code: 'PICKUP_UNAVAILABLE' });
  });

  it('clears a payment method that the new fulfilment makes unavailable', async () => {
    const cart = await seedCart();
    const mgq = await warehouseByCode('MGQ');
    await db.checkoutSession.create({ data: { cartId: cart.id, step: 4, paymentMethod: 'MPESA' } });
    const state = await saveDelivery(ctx(), { fulfilmentType: 'PICKUP', pickupWarehouseId: mgq.id });
    expect(state.session.paymentMethod).toBeNull();
  });
});

describe('savePayment', () => {
  beforeEach(truncateAll);

  it('stores the method, reports the charge total and moves to step 4', async () => {
    await seedCart();
    await saveDelivery(ctx(), { fulfilmentType: 'DELIVERY', address: ADDRESS });
    const state = await savePayment(ctx(), { paymentMethod: 'EVC_PLUS' });
    expect(state.session).toMatchObject({ step: 4, paymentMethod: 'EVC_PLUS', chargeCurrency: 'USD' });
    expect(state.session.chargeTotal?.currency).toBe('USD');
  });

  it('rejects a method that is not available for the country', async () => {
    await seedCart();
    await saveDelivery(ctx(), { fulfilmentType: 'DELIVERY', address: ADDRESS });
    await expect(savePayment(ctx(), { paymentMethod: 'TELEBIRR' })).rejects.toMatchObject({
      code: 'PAYMENT_METHOD_UNAVAILABLE',
    });
  });

  it('accepts loyalty points up to the cap and rejects more', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.create({ data: { userId: user.id, type: 'EARN', points: 100_000 } });
    await seedCart('tok_l', user.id);
    const c = ctx({ cartToken: 'tok_l', userId: user.id });
    await saveDelivery(c, { fulfilmentType: 'DELIVERY', address: ADDRESS });
    const state = await savePayment(c, { paymentMethod: 'EVC_PLUS', loyaltyPointsToRedeem: 50_000 });
    expect(state.session.loyaltyPointsToRedeem).toBe(50_000);
    expect(state.cart.totals.loyaltyDiscount.amount).toBe(50_000);
    await expect(
      savePayment(c, { paymentMethod: 'EVC_PLUS', loyaltyPointsToRedeem: 60_000 }),
    ).rejects.toMatchObject({ code: 'LOYALTY_EXCEEDS_CAP' });
  });

  it('rejects loyalty points a guest cannot have', async () => {
    await seedCart();
    await saveDelivery(ctx(), { fulfilmentType: 'DELIVERY', address: ADDRESS });
    await expect(
      savePayment(ctx(), { paymentMethod: 'EVC_PLUS', loyaltyPointsToRedeem: 100 }),
    ).rejects.toMatchObject({ code: 'LOYALTY_INSUFFICIENT' });
  });
});
