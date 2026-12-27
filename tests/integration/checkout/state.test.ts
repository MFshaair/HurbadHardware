import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';
import { getCheckoutState } from '@/features/checkout';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

const ctx = (over: Partial<Parameters<typeof getCheckoutState>[0]> = {}) => ({
  userId: null,
  cartToken: 'tok_c1',
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  ...over,
});

async function cartWithOneLine(token = 'tok_c1', userId: string | null = null) {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  await db.cart.create({
    data: {
      token,
      userId,
      currency: 'USD',
      items: { create: [{ variantId: variant.id, quantity: 1, unitPriceUsdCentsSeen: 100_000 }] },
    },
  });
}

describe('getCheckoutState', () => {
  // The KES-charge test below upserts ExchangeRate (reference data truncateAll() deliberately
  // keeps — see tests/integration/truncate.ts), so restore the seeded values afterward. Same
  // defensive pattern as tests/integration/currency/{rates,refresh-rates}.test.ts.
  afterAll(async () => {
    const { seedReference } = await import('../../../prisma/seed/index');
    await seedReference();
  });
  beforeEach(truncateAll);

  it('creates a CheckoutSession on first read and returns step 1 with the cart', async () => {
    await cartWithOneLine();
    const state = await getCheckoutState(ctx());
    expect(state.session.step).toBe(1);
    expect(state.session.whatsappOptIn).toBe(true);
    expect(state.session.fulfilmentType).toBe('DELIVERY');
    expect(state.cart.lines).toHaveLength(1);
    expect(await db.checkoutSession.count()).toBe(1);
    // reading twice does not create a second session
    await getCheckoutState(ctx());
    expect(await db.checkoutSession.count()).toBe(1);
  });

  it('lists only the active zones of the checkout country and the pickup warehouses', async () => {
    await cartWithOneLine();
    const state = await getCheckoutState(ctx());
    expect(state.zones.every((z) => z.city.length > 0)).toBe(true);
    expect(state.zones.map((z) => z.city)).toContain('Mogadishu');
    expect(state.zones.map((z) => z.city)).not.toContain('Nairobi');
    expect(state.pickupLocations.map((p) => p.code)).toEqual(['MGQ']);
  });

  it('shows the SO payment methods with USD charge currency before a zone is chosen (COD hidden until a COD zone or pickup)', async () => {
    await cartWithOneLine();
    const state = await getCheckoutState(ctx());
    expect(state.paymentMethods.map((m) => m.method)).toEqual(['EVC_PLUS', 'EDAHAB', 'CARD']);
    expect(state.session.chargeCurrency).toBe('USD');
  });

  it('offers COD once a COD-enabled zone is selected and reports the charge total in the charge currency', async () => {
    await cartWithOneLine();
    const zone = await db.deliveryZone.findFirstOrThrow({ where: { country: 'SO', city: 'Mogadishu' } });
    const cart = await db.cart.findUniqueOrThrow({ where: { token: 'tok_c1' } });
    await db.checkoutSession.create({
      data: { cartId: cart.id, step: 3, deliveryZoneId: zone.id, paymentMethod: 'COD' },
    });
    const state = await getCheckoutState(ctx());
    expect(state.paymentMethods.map((m) => m.method)).toContain('COD');
    expect(state.session.chargeCurrency).toBe('USD');
    expect(state.session.chargeTotal).toEqual({ amount: state.cart.totals.total.amount, currency: 'USD' });
  });

  it('a KE cart displayed in KES charges the card in KES', async () => {
    await cartWithOneLine('tok_ke');
    await db.exchangeRate.upsert({
      where: { currency: 'KES' },
      create: { currency: 'KES', rate: '129', source: 'manual' },
      update: { rate: '129', source: 'manual' },
    });
    const state = await getCheckoutState(ctx({ cartToken: 'tok_ke', country: 'KE', currency: 'KES' }));
    expect(state.paymentMethods.map((m) => m.method)).toEqual(['MPESA', 'CARD']);
    expect(state.paymentMethods.find((m) => m.method === 'CARD')!.chargeCurrency).toBe('KES');
  });

  it('returns the loyalty balance and the server-computed cap for a signed-in user, and zeros for a guest', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.create({ data: { userId: user.id, type: 'EARN', points: 100_000 } });
    await cartWithOneLine('tok_u', user.id);
    const state = await getCheckoutState(ctx({ cartToken: 'tok_u', userId: user.id }));
    expect(state.loyalty.balance).toBe(100_000);
    expect(state.loyalty.maxRedeemable).toBe(50_000); // 50% of a 100 000-cent subtotal
    await cartWithOneLine('tok_g2');
    const guest = await getCheckoutState(ctx({ cartToken: 'tok_g2' }));
    expect(guest.loyalty).toEqual({ balance: 0, maxRedeemable: 0 });
    expect(guest.addresses).toEqual([]);
  });

  it('throws CART_EMPTY when there is nothing to check out', async () => {
    await db.cart.create({ data: { token: 'tok_empty', currency: 'USD' } });
    await expect(getCheckoutState(ctx({ cartToken: 'tok_empty' }))).rejects.toMatchObject({
      code: 'CART_EMPTY',
    });
  });
});
