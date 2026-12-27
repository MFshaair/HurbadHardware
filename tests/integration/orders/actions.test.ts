import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, warehouseByCode } from '../../fixtures/factories';
import { toOrderDetailDTO } from '@/features/orders/dto';
import { cancelOrder, getOrderByNumber } from '@/features/orders';
import { retryPaymentService } from '@/features/payments';
import { resetFakePaymentProvider } from '../../fakes/fake-payment-provider';

async function failedOrder() {
  const product = await createProduct({ variants: [{ priceUsdCents: 100_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'PAYMENT_FAILED',
    cartToken: 'tok_g',
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 100_000 }],
  });
  const mgq = await warehouseByCode('MGQ');
  await db.stockReservation.create({
    data: {
      variantId: variant.id,
      warehouseId: mgq.id,
      quantity: 1,
      status: 'ACTIVE',
      orderId: order.id,
      expiresAt: new Date(Date.now() + 900_000),
    },
  });
  await db.payment.create({
    data: {
      orderId: order.id,
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      status: 'FAILED',
      amountMinor: order.totalMinor,
      amountUsdCents: order.totalUsdCents,
      currency: 'USD',
    },
  });
  return order;
}

describe('toOrderDetailDTO', () => {
  beforeEach(truncateAll);

  it('maps totals, items, fulfilment, payments, timeline, canCancel and the invoice URL', async () => {
    const order = await failedOrder();
    const aggregate = await getOrderByNumber(order.orderNumber);
    const dto = toOrderDetailDTO(aggregate!, { locale: 'en' });
    expect(dto.orderNumber).toBe(order.orderNumber);
    expect(dto.status).toBe('PAYMENT_FAILED');
    expect(dto.items).toHaveLength(1);
    expect(dto.totals.total).toEqual({ amount: order.totalMinor, currency: 'USD' });
    expect(dto.payments[0]).toMatchObject({ method: 'EVC_PLUS', status: 'FAILED' });
    expect(dto.timeline.map((t) => t.status)).toEqual(['PAYMENT_FAILED']);
    expect(dto.canCancel).toBe(true);
    expect(dto.invoiceUrl).toBe(`/api/invoices/${aggregate!.id}`);
    expect(typeof dto.createdAt).toBe('string');
  });

  it('canCancel is false once the order is PROCESSING', async () => {
    const order = await createOrder({ status: 'PROCESSING', cartToken: 'g' });
    const dto = toOrderDetailDTO((await getOrderByNumber(order.orderNumber))!, { locale: 'en' });
    expect(dto.canCancel).toBe(false);
  });
});

describe('customer cancellation (O6)', () => {
  beforeEach(truncateAll);

  it('the owner can cancel a PAYMENT_FAILED order and reservations are released', async () => {
    const order = await failedOrder();
    await cancelOrder({
      orderId: order.id,
      actor: { kind: 'customer', isOwner: true },
      reason: 'Changed my mind',
    });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CANCELLED');
    expect((await db.stockReservation.findFirstOrThrow({ where: { orderId: order.id } })).status).toBe(
      'RELEASED',
    );
  });

  it('a non-owner cannot cancel', async () => {
    const order = await failedOrder();
    await expect(
      cancelOrder({ orderId: order.id, actor: { kind: 'customer', isOwner: false }, reason: 'nope' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('a customer cannot cancel from PROCESSING', async () => {
    const order = await createOrder({ status: 'PROCESSING', cartToken: 'g' });
    await expect(
      cancelOrder({ orderId: order.id, actor: { kind: 'customer', isOwner: true }, reason: 'too late' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('retryPaymentService', () => {
  beforeEach(async () => {
    await truncateAll();
    resetFakePaymentProvider();
  });

  it('moves a PAYMENT_FAILED order back to PENDING_PAYMENT and starts a new payment with the new method', async () => {
    const order = await failedOrder();
    const res = await retryPaymentService({
      orderId: order.id,
      paymentMethod: 'CARD',
      locale: 'en',
      access: { userId: null, role: null, cartToken: 'tok_g' },
    });
    expect(res.kind).toBe('redirect');
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { payments: true } });
    expect(after.status).toBe('PENDING_PAYMENT');
    expect(after.payments).toHaveLength(2);
    expect(after.payments.find((p) => p.id === res.paymentId)!.method).toBe('CARD');
  });

  it('refuses a caller with the wrong guest token', async () => {
    const order = await failedOrder();
    await expect(
      retryPaymentService({
        orderId: order.id,
        paymentMethod: 'CARD',
        locale: 'en',
        access: { userId: null, role: null, cartToken: 'wrong' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
