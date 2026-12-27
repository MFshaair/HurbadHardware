import type { CurrencyCode, Locale, OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import type { Money } from '@/lib/money';
import { isCancellableByCustomer } from './state-machine';
import type { OrderAggregate } from './service';

export interface OrderItemDTO {
  id: string;
  productId: string;
  variantId: string;
  name: string;
  variantLabel: string;
  sku: string;
  imageKey: string | null;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
  serialNumbers: string[];
  warrantyMonths: number;
}

export interface OrderDetailDTO {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  currency: CurrencyCode;
  totals: {
    subtotal: Money;
    discount: Money;
    loyaltyDiscount: Money;
    shipping: Money | null;
    tax: Money;
    total: Money;
    currency: CurrencyCode;
    couponCode: string | null;
    loyaltyPointsRedeemed: number;
  };
  items: OrderItemDTO[];
  fulfilment: {
    type: 'DELIVERY' | 'PICKUP';
    address?: Record<string, string | null>;
    pickup?: { code: string; name: string; city: string; address: string | null; hours: string | null };
  };
  payments: {
    id: string;
    method: PaymentMethod;
    status: PaymentStatus;
    providerRef: string | null;
    receiptNumber: string | null;
    amount: Money;
    checkoutUrl: string | null;
  }[];
  shipments: {
    carrier: string;
    trackingNumber: string | null;
    trackingUrl: string | null;
    events: { status: string; description: string | null; location: string | null; at: string }[];
  }[];
  timeline: { status: OrderStatus; at: string; note: string | null }[];
  canCancel: boolean;
  invoiceUrl: string;
}

const money = (amount: number, currency: CurrencyCode): Money => ({ amount, currency });

/**
 * Every money value is reported in the order's charge currency, converted with the FROZEN
 * `Order.exchangeRate` (07 §3) — the USD cents are multiplied by the stored rate directly.
 */
export function toOrderDetailDTO(order: OrderAggregate, _opts: { locale: Locale }): OrderDetailDTO {
  const rate = Number(order.exchangeRate);
  const toCharge = (usdCents: number): number =>
    order.currency === 'USD' ? usdCents : Math.round((usdCents / 100) * rate * 100);

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    currency: order.currency,
    totals: {
      subtotal: money(toCharge(order.subtotalUsdCents), order.currency),
      discount: money(toCharge(order.discountUsdCents), order.currency),
      loyaltyDiscount: money(toCharge(order.loyaltyDiscountUsdCents), order.currency),
      shipping:
        order.fulfilmentType === 'PICKUP' ? null : money(toCharge(order.shippingUsdCents), order.currency),
      tax: money(toCharge(order.taxUsdCents), order.currency),
      total: money(order.totalMinor, order.currency),
      currency: order.currency,
      couponCode: null,
      loyaltyPointsRedeemed: order.loyaltyPointsRedeemed,
    },
    items: order.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      name: i.productName,
      variantLabel: i.variantLabel,
      sku: i.sku,
      imageKey: i.imageKey,
      quantity: i.quantity,
      unitPrice: money(toCharge(i.unitPriceUsdCents), order.currency),
      lineTotal: money(toCharge(i.lineTotalUsdCents), order.currency),
      serialNumbers: i.serialNumbers,
      warrantyMonths: i.warrantyMonths,
    })),
    fulfilment:
      order.fulfilmentType === 'PICKUP'
        ? {
            type: 'PICKUP',
            pickup: {
              code: order.warehouse.code,
              name: order.warehouse.name,
              city: order.warehouse.city,
              address: order.warehouse.pickupAddress,
              hours: order.warehouse.pickupHours,
            },
          }
        : { type: 'DELIVERY', address: (order.shippingAddress ?? {}) as Record<string, string | null> },
    payments: order.payments.map((p) => ({
      id: p.id,
      method: p.method,
      status: p.status,
      providerRef: p.providerRef,
      receiptNumber: p.receiptNumber,
      amount: money(p.amountMinor, p.currency),
      checkoutUrl: p.checkoutUrl,
    })),
    shipments: order.shipments.map((s) => ({
      carrier: s.carrierName,
      trackingNumber: s.trackingNumber,
      trackingUrl: s.trackingUrl,
      events: s.events.map((e) => ({
        status: e.status,
        description: e.description,
        location: e.location,
        at: e.occurredAt.toISOString(),
      })),
    })),
    timeline: order.statusHistory.map((h) => ({ status: h.to, at: h.createdAt.toISOString(), note: h.note })),
    canCancel: isCancellableByCustomer(order.status),
    invoiceUrl: `/api/invoices/${order.id}`,
  };
}
