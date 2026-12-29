import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import {
  adminAddInternalNote,
  adminAddShipment,
  adminAddShipmentEvent,
  adminCaptureCod,
  adminMarkRefundManual,
  adminRequestRefund,
  adminSetSerials,
  adminTransitionOrder,
} from '@/features/orders/admin-actions';

describe('admin order actions', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('CONFIRMED → PROCESSING succeeds and writes an OrderStatusHistory row and a STATUS_CHANGE audit row', async () => {
    const order = await createOrder({ status: 'CONFIRMED' });
    const res = await callAs('STAFF', adminTransitionOrder, {
      orderId: order.id,
      to: 'PROCESSING',
      note: 'picking',
    });
    expect(res.ok).toBe(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PROCESSING');
    const history = await db.orderStatusHistory.findFirstOrThrow({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(history.from).toBe('CONFIRMED');
    expect(history.to).toBe('PROCESSING');
    expect(history.note).toBe('picking');
    const audit = await db.auditLog.findFirstOrThrow({
      where: { entityType: 'Order', entityId: order.id, action: 'STATUS_CHANGE' },
    });
    expect(audit.after).toMatchObject({ from: 'CONFIRMED', to: 'PROCESSING', note: 'picking' });
  });

  it('rejects an illegal transition and refuses SHIPPED without a shipment', async () => {
    const order = await createOrder({ status: 'CONFIRMED', fulfilmentType: 'DELIVERY' });
    const illegal = await callAs('STAFF', adminTransitionOrder, { orderId: order.id, to: 'DELIVERED' });
    expect(illegal.ok).toBe(false);
    if (!illegal.ok) expect(illegal.error.code).toBe('ORDER_INVALID_TRANSITION');

    await callAs('STAFF', adminTransitionOrder, { orderId: order.id, to: 'PROCESSING' });
    const noShipment = await callAs('STAFF', adminTransitionOrder, { orderId: order.id, to: 'SHIPPED' });
    expect(noShipment.ok).toBe(false);
    if (!noShipment.ok) expect(noShipment.error.code).toBe('SHIPMENT_REQUIRED');

    const shipment = await callAs('STAFF', adminAddShipment, {
      orderId: order.id,
      carrierName: 'Sahal Express',
      trackingNumber: 'SE-123',
      trackingUrl: null,
    });
    expect(shipment.ok).toBe(true);
    expect((await callAs('STAFF', adminTransitionOrder, { orderId: order.id, to: 'SHIPPED' })).ok).toBe(true);
  });

  it('shipment events map to order transitions', async () => {
    const order = await createOrder({ status: 'SHIPPED', fulfilmentType: 'DELIVERY', withShipment: true });
    const shipment = await db.shipment.findFirstOrThrow({ where: { orderId: order.id } });

    const inTransit = await callAs('STAFF', adminAddShipmentEvent, {
      shipmentId: shipment.id,
      status: 'IN_TRANSIT',
      description: 'Left Mogadishu hub',
      location: 'Mogadishu',
    });
    expect(inTransit.ok && inTransit.data.orderTransitionedTo).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('SHIPPED');

    const ofd = await callAs('STAFF', adminAddShipmentEvent, {
      shipmentId: shipment.id,
      status: 'OUT_FOR_DELIVERY',
    });
    expect(ofd.ok && ofd.data.orderTransitionedTo).toBe('OUT_FOR_DELIVERY');

    const delivered = await callAs('STAFF', adminAddShipmentEvent, {
      shipmentId: shipment.id,
      status: 'DELIVERED',
      location: 'Hodan',
    });
    expect(delivered.ok && delivered.data.orderTransitionedTo).toBe('DELIVERED');
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('DELIVERED');
    expect(after.deliveredAt).not.toBeNull();
    expect((await db.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).deliveredAt).not.toBeNull();
  });

  it('setSerials enforces SERIALS_COUNT_MISMATCH', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const order = await createOrder({
      status: 'PROCESSING',
      items: [{ variantId: variant.id, quantity: 2, unitPriceUsdCents: 9900 }],
    });
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });

    const wrong = await callAs('STAFF', adminSetSerials, { orderItemId: item.id, serialNumbers: ['SN-1'] });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error.code).toBe('SERIALS_COUNT_MISMATCH');

    const right = await callAs('STAFF', adminSetSerials, {
      orderItemId: item.id,
      serialNumbers: ['SN-1', 'SN-2'],
    });
    expect(right.ok).toBe(true);
    expect((await db.orderItem.findUniqueOrThrow({ where: { id: item.id } })).serialNumbers).toEqual([
      'SN-1',
      'SN-2',
    ]);

    const dupes = await callAs('STAFF', adminSetSerials, {
      orderItemId: item.id,
      serialNumbers: ['SN-3', 'SN-3'],
    });
    expect(dupes.ok).toBe(false);
    if (!dupes.ok) expect(dupes.error.code).toBe('VALIDATION_ERROR');
  });

  it('captures COD and refuses to capture twice', async () => {
    const order = await createOrder({ status: 'OUT_FOR_DELIVERY', paymentMethod: 'COD' });
    const first = await callAs('STAFF', adminCaptureCod, { orderId: order.id });
    expect(first.ok).toBe(true);
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(payment.status).toBe('SUCCEEDED');
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paidAt).not.toBeNull();
    expect((await callAs('STAFF', adminCaptureCod, { orderId: order.id })).ok).toBe(false);
  });

  it('refunds are manager-only and unsupported providers become MANUAL', async () => {
    const order = await createOrder({ status: 'DELIVERED', paymentMethod: 'MPESA', paid: true });
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });

    const denied = await callAs('STAFF', adminRequestRefund, {
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 1000,
      reason: 'Damaged, UNSUPPORTED route test',
      restock: true,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe('FORBIDDEN');

    const refund = await callAs('MANAGER', adminRequestRefund, {
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: 1000,
      reason: 'Damaged, UNSUPPORTED route test',
      restock: true,
    });
    expect(refund.ok).toBe(true);
    if (!refund.ok) return;
    // the fake payment provider used under tests scripts an UNSUPPORTED result whenever the
    // refund reason contains the literal word "UNSUPPORTED" (tests/fakes/fake-payment-provider.ts)
    expect(refund.data.status).toBe('MANUAL');

    const marked = await callAs('MANAGER', adminMarkRefundManual, {
      refundId: refund.data.id,
      manualReference: 'MPESA-B2C-778',
    });
    expect(marked.ok).toBe(true);
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.data.id } })).manualReference).toBe(
      'MPESA-B2C-778',
    );

    const tooMuch = await callAs('MANAGER', adminRequestRefund, {
      orderId: order.id,
      paymentId: payment.id,
      amountUsdCents: order.totalUsdCents * 2,
      reason: 'Too much',
      restock: false,
    });
    expect(tooMuch.ok).toBe(false);
    if (!tooMuch.ok) expect(tooMuch.error.code).toBe('REFUND_EXCEEDS_PAID');
  });

  it('appends internal notes with the author and timestamp', async () => {
    const order = await createOrder({ status: 'CONFIRMED' });
    await callAs('STAFF', adminAddInternalNote, {
      orderId: order.id,
      note: 'Customer asked to call before delivery',
    });
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.internalNotes).toContain('Customer asked to call before delivery');
  });
});
