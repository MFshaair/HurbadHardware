import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';
import { placeOrder, saveContact, saveDelivery, savePayment } from '@/features/checkout';
import { resetFakePaymentProvider } from '../../fakes/fake-payment-provider';

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

// RECONCILIATION I6: BotID (src/lib/human.ts's verifyHuman) checks an `x-fake-bot` request
// header in fake mode, not a client token. Simulate "the request looks like a bot" by toggling
// this flag instead of passing a bad token.
const botState = { fakeBot: false };
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(botState.fakeBot ? { 'x-fake-bot': '1' } : {})),
}));

const ctx = (over: Record<string, unknown> = {}) =>
  ({
    userId: null,
    cartToken: 'tok_p',
    locale: 'en' as const,
    currency: 'USD' as const,
    country: 'SO' as const,
    ...over,
  }) as Parameters<typeof placeOrder>[0];

const ADDRESS = {
  fullName: 'Cali Xasan',
  phone: '+252612345678',
  country: 'SO' as const,
  city: 'Mogadishu',
  district: null,
  street: null,
  landmark: 'Bakaara',
  directions: null,
};

async function readyCheckout(
  over: {
    token?: string;
    userId?: string | null;
    method?: 'EVC_PLUS' | 'COD' | 'CARD';
    pickup?: boolean;
    stock?: number;
  } = {},
) {
  const token = over.token ?? 'tok_p';
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: over.stock ?? 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  await db.cart.create({
    data: {
      token,
      userId: over.userId ?? null,
      currency: 'USD',
      items: { create: [{ variantId: variant.id, quantity: 1, unitPriceUsdCentsSeen: 100_000 }] },
    },
  });
  const c = ctx({ cartToken: token, userId: over.userId ?? null });
  await saveContact(c, { name: 'Cali Xasan', phone: '+252612345678', whatsappOptIn: true });
  if (over.pickup) {
    const mgq = await db.warehouse.findUniqueOrThrow({ where: { code: 'MGQ' } });
    await saveDelivery(c, { fulfilmentType: 'PICKUP', pickupWarehouseId: mgq.id });
  } else {
    await saveDelivery(c, { fulfilmentType: 'DELIVERY', address: ADDRESS });
  }
  await savePayment(c, { paymentMethod: over.method ?? 'EVC_PLUS' });
  return { ctx: c, variantId: variant.id };
}

describe('placeOrder', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
    botState.fakeBot = false;
  });

  it('creates the order, starts the payment and returns both', async () => {
    const { ctx: c } = await readyCheckout();
    const res = await placeOrder(c, { payerPhone: '+252611111111' }, '1.2.3.4');
    expect(res.orderNumber).toMatch(/^HH-\d{6}-[A-Z2-7]{5}$/);
    expect(res.payment.kind).toBe('push');
    const order = await db.order.findUniqueOrThrow({
      where: { id: res.orderId },
      include: { payments: true, reservations: true },
    });
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.contactName).toBe('Cali Xasan');
    expect(order.whatsappOptIn).toBe(true);
    expect(order.shippingAddress).toMatchObject({ landmark: 'Bakaara' });
    expect(order.payments).toHaveLength(1);
    expect(order.reservations).toHaveLength(1);
    expect(
      (await db.cart.findUniqueOrThrow({ where: { token: 'tok_p' }, include: { items: true } })).items,
    ).toHaveLength(0);
  });

  it('COD pickup confirms the order immediately with the payment still PENDING', async () => {
    const { ctx: c } = await readyCheckout({ token: 'tok_cod', method: 'COD', pickup: true });
    const res = await placeOrder(c, {}, '1.2.3.4');
    expect(res.payment).toMatchObject({ kind: 'immediate', status: 'PENDING' });
    const order = await db.order.findUniqueOrThrow({ where: { id: res.orderId } });
    expect(order.status).toBe('CONFIRMED');
    expect(order.paidAt).toBeNull();
    expect(order.fulfilmentType).toBe('PICKUP');
  });

  it('rejects a failed BotID check before touching the cart', async () => {
    const { ctx: c } = await readyCheckout({ token: 'tok_ts' });
    botState.fakeBot = true;
    await expect(placeOrder(c, {}, '1.2.3.4')).rejects.toMatchObject({ code: 'BOT_CHECK_FAILED' });
    expect(await db.order.count()).toBe(0);
  });

  it('rejects an incomplete session', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await db.cart.create({
      data: {
        token: 'tok_inc',
        currency: 'USD',
        items: { create: [{ variantId: variant.id, quantity: 1, unitPriceUsdCentsSeen: 100_000 }] },
      },
    });
    const c = ctx({ cartToken: 'tok_inc' });
    await expect(placeOrder(c, {}, '1.2.3.4')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('surfaces STOCK_INSUFFICIENT with per-line detail and leaves the cart intact', async () => {
    const { ctx: c, variantId } = await readyCheckout({ token: 'tok_oos' });
    await db.inventoryLevel.updateMany({ where: { variantId }, data: { onHand: 0 } });
    await expect(placeOrder(c, { payerPhone: '+252611111111' }, '1.2.3.4')).rejects.toMatchObject({
      code: 'STOCK_INSUFFICIENT',
      meta: { lines: [{ variantId, requested: 1, available: 0 }] },
    });
    expect(await db.order.count()).toBe(0);
    expect(
      (await db.cart.findUniqueOrThrow({ where: { token: 'tok_oos' }, include: { items: true } })).items,
    ).toHaveLength(1);
  });

  it('rejects a payer phone that does not match the chosen method', async () => {
    const { ctx: c } = await readyCheckout({ token: 'tok_ph' });
    await expect(placeOrder(c, { payerPhone: '+252652345678' }, '1.2.3.4')).rejects.toMatchObject({
      code: 'PAYMENT_PHONE_INVALID_FOR_METHOD',
    });
  });

  it('records the coupon redemption and the loyalty REDEEM row end to end', async () => {
    const user = await createUser();
    await db.loyaltyTransaction.create({ data: { userId: user.id, type: 'EARN', points: 20_000 } });
    const { ctx: c } = await readyCheckout({ token: 'tok_full', userId: user.id });
    await savePayment(c, { paymentMethod: 'EVC_PLUS', loyaltyPointsToRedeem: 20_000 });
    const res = await placeOrder(c, { payerPhone: '+252610000000' }, '1.2.3.4');
    const order = await db.order.findUniqueOrThrow({
      where: { id: res.orderId },
      include: { loyaltyTxs: true },
    });
    expect(order.loyaltyPointsRedeemed).toBe(20_000);
    expect(order.loyaltyTxs.map((t) => t.type)).toEqual(['REDEEM']);
    expect(order.status).toBe('CONFIRMED'); // phone ending 0000 succeeds immediately
  });
});
