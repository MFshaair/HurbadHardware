import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PackingSlip } from '@/components/admin/orders/PackingSlip';
import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

const order = {
  id: 'o1',
  orderNumber: 'HH-260913-AB12X',
  status: 'PROCESSING',
  createdAt: '2026-09-13T08:00:00.000Z',
  paidAt: '2026-09-13T08:05:00.000Z',
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  locale: 'en',
  country: 'SO',
  currency: 'USD',
  exchangeRate: '1',
  totals: {
    subtotalUsdCents: 29900,
    discountUsdCents: 0,
    loyaltyDiscountUsdCents: 0,
    shippingUsdCents: 500,
    taxUsdCents: 0,
    totalUsdCents: 30400,
    totalMinor: 30400,
  },
  contact: { name: 'Ali Hassan', phone: '+252612345678', email: null, whatsappOptIn: true },
  customer: null,
  fulfilment: {
    type: 'DELIVERY',
    shippingAddress: { fullName: 'Ali Hassan', city: 'Mogadishu', landmark: 'Near Peace Hotel' },
    pickupWarehouse: null,
    zone: null,
  },
  items: [
    {
      id: 'i1',
      productId: 'p1',
      productName: 'Test Phone X',
      variantLabel: '256 GB',
      sku: 'TP-X-256',
      imageUrl: null,
      quantity: 2,
      unitPriceUsdCents: 14950,
      lineTotalUsdCents: 29900,
      serialNumbers: ['SN-1', 'SN-2'],
      warrantyMonths: 12,
    },
  ],
  payments: [],
  refunds: [],
  shipments: [],
  statusHistory: [],
  notifications: [],
  auditEntries: [],
  internalNotes: null,
  allowedTransitions: [],
} as unknown as AdminOrderDetailDTO;

describe('PackingSlip', () => {
  it('shows the order number, address, quantities and serial numbers', () => {
    render(<PackingSlip order={order} storeName="Hurbad Hardware" />);
    expect(screen.getByText('HH-260913-AB12X')).toBeInTheDocument();
    expect(screen.getByText('Near Peace Hotel')).toBeInTheDocument();
    expect(screen.getByText('TP-X-256')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('SN-1, SN-2')).toBeInTheDocument();
  });
  it('shows the pickup location for pickup orders', () => {
    render(
      <PackingSlip
        storeName="Hurbad Hardware"
        order={{
          ...order,
          fulfilment: {
            type: 'PICKUP',
            shippingAddress: null,
            pickupWarehouse: { code: 'MGQ', name: 'Mogadishu store', city: 'Mogadishu' },
            zone: null,
          },
        }}
      />,
    );
    expect(screen.getByText(/Mogadishu store/)).toBeInTheDocument();
  });
});
