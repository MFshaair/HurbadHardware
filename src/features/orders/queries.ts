import type { OrderStatus, FulfilmentType } from '@prisma/client';
import { db } from '@/lib/db';
import type { Money } from '@/lib/money';
import { storage } from '@/lib/providers';
import { maskPhone } from '@/lib/logger';
import { isCancellableByCustomer } from './state-machine';

export { maskPhone };

export const ORDERS_PAGE_SIZE = 10;

export interface OrderSummaryDTO {
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  total: Money;
  itemCount: number;
  firstItemName: string;
  firstItemImageUrl: string | null;
  canCancel: boolean;
}

export interface OrderTimelineEntryDTO {
  status: OrderStatus;
  at: string;
  note: string | null;
}

export interface OrderShipmentDTO {
  carrier: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  events: { status: string; description: string | null; location: string | null; at: string }[];
}

export interface OrderTrackingDTO {
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  maskedPhone: string;
  timeline: OrderTimelineEntryDTO[];
  shipments: OrderShipmentDTO[];
  fulfilmentType: FulfilmentType;
  itemCount: number;
}

function toTimeline(
  history: { to: OrderStatus; note: string | null; createdAt: Date }[],
): OrderTimelineEntryDTO[] {
  return history
    .slice()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((h) => ({ status: h.to, at: h.createdAt.toISOString(), note: h.note }));
}

function toShipments(
  shipments: {
    carrierName: string;
    trackingNumber: string | null;
    trackingUrl: string | null;
    events: { status: string; description: string | null; location: string | null; occurredAt: Date }[];
  }[],
): OrderShipmentDTO[] {
  return shipments.map((s) => ({
    carrier: s.carrierName,
    trackingNumber: s.trackingNumber,
    trackingUrl: s.trackingUrl,
    events: s.events
      .slice()
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
      .map((e) => ({
        status: e.status,
        description: e.description,
        location: e.location,
        at: e.occurredAt.toISOString(),
      })),
  }));
}

export async function listMyOrders(
  userId: string,
  page = 1,
): Promise<{ items: OrderSummaryDTO[]; total: number }> {
  const skip = (Math.max(1, page) - 1) * ORDERS_PAGE_SIZE;
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: ORDERS_PAGE_SIZE,
      select: {
        orderNumber: true,
        status: true,
        createdAt: true,
        totalMinor: true,
        currency: true,
        items: { select: { productName: true, imageKey: true, quantity: true } },
      },
    }),
    db.order.count({ where: { userId } }),
  ]);
  return {
    total,
    items: rows.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
      total: { amount: o.totalMinor, currency: o.currency },
      itemCount: o.items.reduce((n, i) => n + i.quantity, 0),
      firstItemName: o.items[0]?.productName ?? '',
      firstItemImageUrl: o.items[0]?.imageKey ? storage.publicUrl(o.items[0].imageKey) : null,
      canCancel: isCancellableByCustomer(o.status),
    })),
  };
}

/** O4: public tracking. Matches on order number + exact E.164 phone, returns no PII beyond the masked phone. */
export async function getOrderTracking(orderNumber: string, phone: string): Promise<OrderTrackingDTO | null> {
  const order = await db.order.findFirst({
    where: { orderNumber, contactPhone: phone },
    select: {
      orderNumber: true,
      status: true,
      createdAt: true,
      contactPhone: true,
      fulfilmentType: true,
      items: { select: { quantity: true } },
      statusHistory: { select: { to: true, note: true, createdAt: true } },
      shipments: {
        select: {
          carrierName: true,
          trackingNumber: true,
          trackingUrl: true,
          events: { select: { status: true, description: true, location: true, occurredAt: true } },
        },
      },
    },
  });
  if (!order) return null;
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    maskedPhone: maskPhone(order.contactPhone) ?? '***',
    timeline: toTimeline(order.statusHistory),
    shipments: toShipments(order.shipments),
    fulfilmentType: order.fulfilmentType,
    itemCount: order.items.reduce((n, i) => n + i.quantity, 0),
  };
}
