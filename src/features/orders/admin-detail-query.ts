import type { Role } from '@prisma/client';
import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { listAuditLog } from '@/features/admin/audit-queries';
import { ORDER_TRANSITIONS, canTransition } from './state-machine';

export async function getAdminOrder(orderId: string, actor: { userId: string; role: Role }) {
  const o = await db.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      items: { orderBy: { id: 'asc' } },
      payments: {
        orderBy: { createdAt: 'desc' },
        include: { refunds: { select: { amountUsdCents: true, status: true } } },
      },
      refunds: {
        orderBy: { createdAt: 'desc' },
        include: { requestedBy: { select: { name: true, email: true } } },
      },
      shipments: {
        orderBy: { createdAt: 'asc' },
        include: {
          events: {
            orderBy: { occurredAt: 'asc' },
            include: { actor: { select: { name: true, email: true } } },
          },
        },
      },
      statusHistory: {
        orderBy: { createdAt: 'asc' },
        include: { actor: { select: { name: true, email: true } } },
      },
      deliveryZone: { select: { nameEn: true, city: true, etaMinDays: true, etaMaxDays: true } },
      warehouse: { select: { code: true, name: true, city: true } },
    },
  });
  if (!o) return null;

  const [notifications, audit] = await Promise.all([
    db.notificationLog.findMany({
      where: {
        OR: [
          { dedupeKey: { contains: o.id } },
          { payload: { path: ['orderNumber'], equals: o.orderNumber } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, templateKey: true, channel: true, recipient: true, status: true, createdAt: true },
    }),
    listAuditLog({ entityType: 'Order', entityId: o.id, page: 1 }),
  ]);

  const storage = getStorage();
  const pickup = o.pickupWarehouseId ? o.warehouse : null;
  const hasCodPayment = o.payments.some((p) => p.method === 'COD');

  const allowedTransitions = ORDER_TRANSITIONS[o.status].filter(
    (to) =>
      canTransition({ status: o.status, fulfilmentType: o.fulfilmentType, hasCodPayment }, to, {
        kind: 'staff',
        userId: actor.userId,
        role: actor.role,
      }).ok,
  );

  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    cancelReason: o.cancelReason,
    locale: o.locale,
    country: o.country,
    currency: o.currency,
    exchangeRate: o.exchangeRate.toString(),
    totals: {
      subtotalUsdCents: o.subtotalUsdCents,
      discountUsdCents: o.discountUsdCents,
      loyaltyDiscountUsdCents: o.loyaltyDiscountUsdCents,
      shippingUsdCents: o.shippingUsdCents,
      taxUsdCents: o.taxUsdCents,
      totalUsdCents: o.totalUsdCents,
      totalMinor: o.totalMinor,
    },
    contact: {
      name: o.contactName,
      phone: o.contactPhone,
      email: o.contactEmail,
      whatsappOptIn: o.whatsappOptIn,
    },
    customer: o.user,
    fulfilment: {
      type: o.fulfilmentType,
      shippingAddress: o.shippingAddress as Record<string, string> | null,
      pickupWarehouse: pickup ? { code: pickup.code, name: pickup.name, city: pickup.city } : null,
      zone: o.deliveryZone,
    },
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      variantLabel: i.variantLabel,
      sku: i.sku,
      imageUrl: i.imageKey ? storage.publicUrl(i.imageKey) : null,
      quantity: i.quantity,
      unitPriceUsdCents: i.unitPriceUsdCents,
      lineTotalUsdCents: i.lineTotalUsdCents,
      serialNumbers: i.serialNumbers,
      warrantyMonths: i.warrantyMonths,
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      method: p.method,
      provider: p.provider,
      status: p.status,
      amountMinor: p.amountMinor,
      currency: p.currency,
      amountUsdCents: p.amountUsdCents,
      providerRef: p.providerRef,
      receiptNumber: p.receiptNumber,
      failureMessage: p.failureMessage,
      createdAt: p.createdAt.toISOString(),
      refundedUsdCents: p.refunds
        .filter((r) => r.status === 'SUCCEEDED' || r.status === 'MANUAL')
        .reduce((s, r) => s + r.amountUsdCents, 0),
    })),
    refunds: o.refunds.map((r) => ({
      id: r.id,
      amountUsdCents: r.amountUsdCents,
      status: r.status,
      reason: r.reason,
      manualReference: r.manualReference,
      providerRef: r.providerRef,
      createdAt: r.createdAt.toISOString(),
      requestedBy: r.requestedBy.name ?? r.requestedBy.email ?? 'staff',
    })),
    shipments: o.shipments.map((s) => ({
      id: s.id,
      carrierName: s.carrierName,
      trackingNumber: s.trackingNumber,
      trackingUrl: s.trackingUrl,
      shippedAt: s.shippedAt?.toISOString() ?? null,
      deliveredAt: s.deliveredAt?.toISOString() ?? null,
      events: s.events.map((e) => ({
        id: e.id,
        status: e.status,
        description: e.description,
        location: e.location,
        occurredAt: e.occurredAt.toISOString(),
        actor: e.actor?.name ?? e.actor?.email ?? 'system',
      })),
    })),
    statusHistory: o.statusHistory.map((h) => ({
      id: h.id,
      from: h.from,
      to: h.to,
      note: h.note,
      actor: h.actor?.name ?? h.actor?.email ?? 'system',
      createdAt: h.createdAt.toISOString(),
    })),
    notifications: notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    auditEntries: audit.items,
    internalNotes: o.internalNotes,
    allowedTransitions,
  };
}

export type AdminOrderDetailDTO = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;
