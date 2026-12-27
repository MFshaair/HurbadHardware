import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { ReviewStep } from '@/components/checkout/ReviewStep';
import type { CheckoutStateDTO } from '@/features/checkout';

const placeOrder = vi.fn();
const push = vi.fn();
vi.mock('@/features/checkout/actions', () => ({
  placeOrder: (...a: unknown[]): unknown => placeOrder(...a),
}));
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: (): unknown => ({ push, replace: push }),
}));

const state = {
  session: {
    step: 4,
    contactName: 'Cali Xasan',
    contactPhone: '+252612345678',
    contactEmail: null,
    whatsappOptIn: true,
    fulfilmentType: 'DELIVERY',
    address: {
      fullName: 'Cali Xasan',
      phone: '+252612345678',
      country: 'SO',
      city: 'Mogadishu',
      district: null,
      street: null,
      landmark: 'Bakaara',
      directions: null,
    },
    pickupWarehouseId: null,
    deliveryZoneId: 'z1',
    paymentMethod: 'EVC_PLUS',
    loyaltyPointsToRedeem: 0,
    notes: null,
    chargeCurrency: 'USD',
    chargeTotal: { amount: 10300, currency: 'USD' },
  },
  cart: {
    id: 'c',
    lines: [
      {
        id: 'l1',
        variantId: 'v1',
        productSlug: 's',
        name: 'Galaxy S25',
        variantLabel: '256 GB',
        image: null,
        quantity: 1,
        unitPrice: {
          price: { amount: 10000, currency: 'USD' },
          compareAt: null,
          usdCents: 10000,
          promotion: null,
        },
        lineTotal: { amount: 10000, currency: 'USD' },
        availableQty: 5,
        priceChanged: false,
        stockIssue: 'NONE',
      },
    ],
    totals: {
      subtotal: { amount: 10000, currency: 'USD' },
      discount: { amount: 0, currency: 'USD' },
      loyaltyDiscount: { amount: 0, currency: 'USD' },
      shipping: { amount: 300, currency: 'USD' },
      tax: { amount: 0, currency: 'USD' },
      total: { amount: 10300, currency: 'USD' },
      currency: 'USD',
      couponCode: null,
      loyaltyPointsRedeemed: 0,
      freeShippingRemaining: null,
    },
    itemCount: 1,
    warnings: [],
  },
  addresses: [],
  zones: [],
  pickupLocations: [],
  paymentMethods: [
    {
      method: 'EVC_PLUS',
      provider: 'WAAFIPAY',
      displayName: 'EVC Plus',
      instructions: null,
      chargeCurrency: 'USD',
      requiresPayerPhone: true,
      position: 1,
    },
  ],
  loyalty: { balance: 0, maxRedeemable: 0 },
} as unknown as CheckoutStateDTO;

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('ReviewStep', () => {
  beforeEach(() => {
    placeOrder.mockReset();
    push.mockReset();
  });

  it('shows the items, the delivery address, the method and the total charged', () => {
    wrap(<ReviewStep state={state} payerPhone="+252611111111" onPlaced={vi.fn()} />);
    expect(screen.getByText('Galaxy S25')).toBeInTheDocument();
    expect(screen.getByText(/Bakaara/)).toBeInTheDocument();
    expect(screen.getByText('EVC Plus')).toBeInTheDocument();
    expect(screen.getByText('Total charged')).toBeInTheDocument();
  });

  it('places the order and routes to the pay page for a push payment', async () => {
    placeOrder.mockResolvedValue({
      ok: true,
      data: {
        orderId: 'o1',
        orderNumber: 'HH-260910-ABCDE',
        payment: { paymentId: 'p1', kind: 'push', orderNumber: 'HH-260910-ABCDE', status: 'PENDING' },
      },
    });
    wrap(<ReviewStep state={state} payerPhone="+252611111111" onPlaced={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await waitFor(() => {
      expect(placeOrder).toHaveBeenCalledWith({ payerPhone: '+252611111111' });
    });
    expect(push).toHaveBeenCalledWith('/checkout/pay/o1');
  });

  it('routes straight to the confirmation page for an immediate success', async () => {
    placeOrder.mockResolvedValue({
      ok: true,
      data: {
        orderId: 'o2',
        orderNumber: 'HH-260910-BBBBB',
        payment: { paymentId: 'p2', kind: 'immediate', orderNumber: 'HH-260910-BBBBB', status: 'SUCCEEDED' },
      },
    });
    wrap(<ReviewStep state={state} payerPhone="+252610000000" onPlaced={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/order/HH-260910-BBBBB/confirmation');
    });
  });

  it('surfaces STOCK_INSUFFICIENT and keeps the button usable', async () => {
    placeOrder.mockResolvedValue({
      ok: false,
      error: { code: 'STOCK_INSUFFICIENT', message: 'Insufficient stock' },
    });
    wrap(<ReviewStep state={state} payerPhone="+252611111111" onPlaced={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Insufficient stock');
    });
    expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });

  it('disables the button while the order is being placed', async () => {
    let resolve!: (v: unknown) => void;
    placeOrder.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    wrap(<ReviewStep state={state} payerPhone="+252611111111" onPlaced={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Placing your order…' })).toBeDisabled();
    });
    resolve({ ok: false, error: { code: 'INTERNAL', message: 'x' } });
  });
});
