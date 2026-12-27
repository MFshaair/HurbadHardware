import { beforeEach, describe, expect, it, vi } from 'vitest';

const CTX = {
  userId: null,
  role: null,
  amr: [] as string[],
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  cartToken: 'tok_inv',
  ip: '127.0.0.1',
  requestId: 'req-1',
};
vi.mock('@/lib/action-context', () => ({ resolveRequestContext: async () => CTX }));

import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser, createOrder } from '../../fixtures/factories';
import { getOrderByNumber } from '@/features/orders';
import { renderInvoicePdf } from '@/features/orders/invoice';
import { GET } from '@/app/api/invoices/[orderId]/route';
import { getStorage } from '@/lib/providers';

async function paidOrder() {
  const product = await createProduct({ variants: [{ priceUsdCents: 129_900, stock: 3 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'DELIVERED',
    cartToken: 'tok_inv',
    totalUsdCents: 130_200,
    totalMinor: 130_200,
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 129_900 }],
  });
  await db.order.update({
    where: { id: order.id },
    data: { paidAt: new Date(), shippingUsdCents: 300, taxUsdCents: 0 },
  });
  await db.payment.create({
    data: {
      orderId: order.id,
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      status: 'SUCCEEDED',
      amountMinor: 130_200,
      amountUsdCents: 130_200,
      currency: 'USD',
      receiptNumber: 'RCPT-1',
    },
  });
  await db.orderItem.updateMany({ where: { orderId: order.id }, data: { serialNumbers: ['SN-0001'] } });
  return order;
}

const req = () => new Request('http://localhost/api/invoices/x');

describe('renderInvoicePdf', () => {
  beforeEach(truncateAll);

  it('produces a PDF buffer', async () => {
    const order = await paidOrder();
    const aggregate = await getOrderByNumber(order.orderNumber);
    if (!aggregate) throw new Error('order not found');
    const buffer = await renderInvoicePdf({
      order: aggregate,
      store: { name: 'Hurbad Hardware', whatsapp: '+252612345678', email: 'orders@hurbad.local' },
      locale: 'en',
    });
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buffer.byteLength).toBeGreaterThan(1_000);
  });
});

describe('GET /api/invoices/[orderId]', () => {
  beforeEach(truncateAll);

  it('streams the PDF for the matching guest token and caches the key in Supabase Storage', async () => {
    const order = await paidOrder();
    const res = await GET(req(), { params: Promise.resolve({ orderId: order.id }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain(`${order.orderNumber}.pdf`);
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.invoiceKey).toBe(`invoices/${order.orderNumber}.pdf`);
    if (after.invoiceKey === null) throw new Error('invoiceKey not set');
    expect((await getStorage().get(after.invoiceKey)).byteLength).toBeGreaterThan(1_000);
  });

  it('serves the cached object on the second request without re-rendering', async () => {
    const order = await paidOrder();
    await GET(req(), { params: Promise.resolve({ orderId: order.id }) });
    const key = (await db.order.findUniqueOrThrow({ where: { id: order.id } })).invoiceKey;
    if (key === null) throw new Error('invoiceKey not set');
    await getStorage().put(key, Buffer.from('%PDF-CACHED'), 'application/pdf');
    const res = await GET(req(), { params: Promise.resolve({ orderId: order.id }) });
    expect(Buffer.from(await res.arrayBuffer()).toString('latin1')).toBe('%PDF-CACHED');
  });

  it('does not cache an unpaid order but still renders it', async () => {
    const order = await createOrder({ status: 'PENDING_PAYMENT', cartToken: 'tok_inv' });
    const res = await GET(req(), { params: Promise.resolve({ orderId: order.id }) });
    expect(res.status).toBe(200);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).invoiceKey).toBeNull();
  });

  it('404s for a caller with no claim on the order (IDOR)', async () => {
    const other = await createUser();
    const order = await createOrder({ status: 'PENDING_PAYMENT', userId: other.id });
    const res = await GET(req(), { params: Promise.resolve({ orderId: order.id }) });
    expect(res.status).toBe(404);
  });

  it('404s for an unknown order id', async () => {
    const res = await GET(req(), { params: Promise.resolve({ orderId: 'nope' }) });
    expect(res.status).toBe(404);
  });
});
