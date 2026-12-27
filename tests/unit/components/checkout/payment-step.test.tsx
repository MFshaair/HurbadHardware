import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { PaymentStep } from '@/components/checkout/PaymentStep';
import type { CheckoutStateDTO } from '@/features/checkout';

const saveCheckoutPayment = vi.fn();
vi.mock('@/features/checkout/actions', () => ({
  saveCheckoutPayment: (...a: unknown[]): unknown => saveCheckoutPayment(...a),
}));
vi.mock('@/components/layout/store-context', () => ({
  useStore: (): unknown => ({ locale: 'en', currency: 'USD', country: 'SO', userId: 'u1' }),
}));

const methods = [
  {
    method: 'EVC_PLUS',
    provider: 'WAAFIPAY',
    displayName: 'EVC Plus',
    instructions: null,
    chargeCurrency: 'USD',
    requiresPayerPhone: true,
    position: 1,
  },
  {
    method: 'CARD',
    provider: 'STRIPE',
    displayName: 'Visa / Mastercard',
    instructions: null,
    chargeCurrency: 'USD',
    requiresPayerPhone: false,
    position: 5,
  },
] as unknown as CheckoutStateDTO['paymentMethods'];

const state = (over: Partial<CheckoutStateDTO> = {}): CheckoutStateDTO =>
  ({
    session: {
      step: 3,
      contactName: 'Cali',
      contactPhone: '+252612345678',
      contactEmail: null,
      whatsappOptIn: true,
      fulfilmentType: 'DELIVERY',
      address: null,
      pickupWarehouseId: null,
      deliveryZoneId: 'z1',
      paymentMethod: null,
      loyaltyPointsToRedeem: 0,
      notes: null,
      chargeCurrency: 'USD',
      chargeTotal: null,
    },
    cart: {
      id: 'c',
      lines: [],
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
    paymentMethods: methods,
    loyalty: { balance: 4000, maxRedeemable: 5000 },
    ...over,
  }) as unknown as CheckoutStateDTO;

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('PaymentStep', () => {
  beforeEach(() => {
    saveCheckoutPayment.mockReset();
  });

  it('lists the available methods with their logos and no default selection', () => {
    wrap(<PaymentStep state={state()} payerPhone="" onPayerPhoneChange={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /EVC Plus/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Visa \/ Mastercard/ })).not.toBeChecked();
    expect(screen.getAllByRole('presentation', { hidden: true }).length).toBeGreaterThan(0);
  });

  it('asks for the payer phone only for a mobile-money method', async () => {
    wrap(<PaymentStep state={state()} payerPhone="" onPayerPhoneChange={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByLabelText('Phone number to pay from')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /EVC Plus/ }));
    expect(screen.getByLabelText('Phone number to pay from')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Visa \/ Mastercard/ }));
    expect(screen.queryByLabelText('Phone number to pay from')).not.toBeInTheDocument();
  });

  it('caps the loyalty slider at the smaller of balance and cap', () => {
    wrap(<PaymentStep state={state()} payerPhone="" onPayerPhoneChange={vi.fn()} onSaved={vi.fn()} />);
    const slider = screen.getByRole('slider', { name: /points/i });
    expect(slider).toHaveAttribute('aria-valuemax', '4000');
    expect(screen.getByText('You have 4,000 points')).toBeInTheDocument();
  });

  it('hides the loyalty control when there is nothing to redeem', () => {
    wrap(
      <PaymentStep
        state={state({ loyalty: { balance: 0, maxRedeemable: 0 } })}
        payerPhone=""
        onPayerPhoneChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByText('Collect points on this order and use them next time.')).toBeInTheDocument();
  });

  it('submits the method, points and notes', async () => {
    saveCheckoutPayment.mockResolvedValue({ ok: true, data: state() });
    wrap(
      <PaymentStep
        state={state()}
        payerPhone="+252611111111"
        onPayerPhoneChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: /EVC Plus/ }));
    await userEvent.type(screen.getByLabelText('Order notes (optional)'), 'Call before you arrive');
    await userEvent.click(screen.getByRole('button', { name: 'Continue to review' }));
    await waitFor(() => {
      expect(saveCheckoutPayment).toHaveBeenCalledWith({
        paymentMethod: 'EVC_PLUS',
        loyaltyPointsToRedeem: 0,
        notes: 'Call before you arrive',
      });
    });
  });

  it('shows the server error for an invalid payer phone', async () => {
    saveCheckoutPayment.mockResolvedValue({
      ok: false,
      error: {
        code: 'PAYMENT_PHONE_INVALID_FOR_METHOD',
        message: 'Phone number does not belong to this payment method',
      },
    });
    wrap(
      <PaymentStep
        state={state()}
        payerPhone="+252652345678"
        onPayerPhoneChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: /EVC Plus/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue to review' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('does not belong to this payment method');
    });
  });
});
