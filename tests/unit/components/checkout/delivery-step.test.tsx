import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { DeliveryStep } from '@/components/checkout/DeliveryStep';

const saveCheckoutDelivery = vi.fn();
vi.mock('@/features/checkout/actions', () => ({
  saveCheckoutDelivery: (...a: unknown[]): unknown => saveCheckoutDelivery(...a),
}));
vi.mock('@/components/layout/store-context', () => ({
  useStore: () => ({ locale: 'en', currency: 'USD', country: 'SO', userId: null }),
}));

const state = {
  session: {
    step: 2,
    contactName: 'Cali',
    contactPhone: '+252612345678',
    contactEmail: null,
    whatsappOptIn: true,
    fulfilmentType: 'DELIVERY',
    address: null,
    pickupWarehouseId: null,
    deliveryZoneId: null,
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
      subtotal: { amount: 0, currency: 'USD' },
      discount: { amount: 0, currency: 'USD' },
      loyaltyDiscount: { amount: 0, currency: 'USD' },
      shipping: null,
      tax: { amount: 0, currency: 'USD' },
      total: { amount: 0, currency: 'USD' },
      currency: 'USD',
      couponCode: null,
      loyaltyPointsRedeemed: 0,
      freeShippingRemaining: null,
    },
    itemCount: 0,
    warnings: [],
  },
  addresses: [
    {
      id: 'addr1',
      label: 'Home',
      fullName: 'Cali Xasan',
      phone: '+252612345678',
      country: 'SO',
      city: 'Mogadishu',
      district: null,
      street: null,
      landmark: null,
      directions: null,
      isDefault: true,
    },
  ],
  zones: [
    {
      id: 'z1',
      city: 'Mogadishu',
      name: 'Mogadishu',
      feeUsdCents: 300,
      freeShippingThresholdUsdCents: 50000,
      codEnabled: true,
      etaMinDays: 1,
      etaMaxDays: 2,
    },
    {
      id: 'z2',
      city: 'Hargeisa',
      name: 'Hargeisa',
      feeUsdCents: 800,
      freeShippingThresholdUsdCents: null,
      codEnabled: false,
      etaMinDays: 2,
      etaMaxDays: 4,
    },
  ],
  pickupLocations: [
    {
      id: 'w1',
      code: 'MGQ',
      name: 'Hurbad Mogadishu',
      city: 'Mogadishu',
      address: 'KM4',
      hours: 'Sat–Thu 09:00–20:00',
    },
  ],
  paymentMethods: [],
  loyalty: { balance: 0, maxRedeemable: 0 },
} as never;

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('DeliveryStep', () => {
  beforeEach(() => saveCheckoutDelivery.mockReset());

  it('offers delivery and pickup, delivery selected by default', () => {
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Delivery' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Pick up from the store' })).not.toBeChecked();
  });

  it('lists the saved address and submits it by id', async () => {
    saveCheckoutDelivery.mockResolvedValue({ ok: true, data: state });
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole('radio', { name: /Cali Xasan/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => {
      expect(saveCheckoutDelivery).toHaveBeenCalledWith({ fulfilmentType: 'DELIVERY', addressId: 'addr1' });
    });
  });

  it('city options come from the zones and the eta is shown once a city is chosen', async () => {
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Use a new address' }));
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Hargeisa');
    expect(screen.getByText('Arrives in 2–4 days')).toBeInTheDocument();
    expect(screen.queryByLabelText(/postal/i)).not.toBeInTheDocument();
  });

  it('submits a new address with the landmark', async () => {
    saveCheckoutDelivery.mockResolvedValue({ ok: true, data: state });
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Use a new address' }));
    // The field is pre-filled from the contact step's name (real production behaviour, so the
    // customer doesn't have to retype it) — clear it first since userEvent.type() appends.
    await userEvent.clear(screen.getByLabelText('Full name'));
    await userEvent.type(screen.getByLabelText('Full name'), 'Hodan Cabdi');
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Mogadishu');
    await userEvent.type(screen.getByLabelText('Nearest landmark'), 'Near Bakaara');
    await userEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => {
      expect(saveCheckoutDelivery).toHaveBeenCalledWith(
        expect.objectContaining({
          fulfilmentType: 'DELIVERY',
          address: expect.objectContaining({
            fullName: 'Hodan Cabdi',
            city: 'Mogadishu',
            landmark: 'Near Bakaara',
            country: 'SO',
          }),
        }),
      );
    });
  });

  it('pickup shows the location hours and submits the warehouse id', async () => {
    saveCheckoutDelivery.mockResolvedValue({ ok: true, data: state });
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Pick up from the store' }));
    expect(screen.getByText('Sat–Thu 09:00–20:00', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('No delivery fee for store pickup.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Hurbad Mogadishu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => {
      expect(saveCheckoutDelivery).toHaveBeenCalledWith({
        fulfilmentType: 'PICKUP',
        pickupWarehouseId: 'w1',
      });
    });
  });

  it('renders the DELIVERY_ZONE_UNAVAILABLE error from the server', async () => {
    saveCheckoutDelivery.mockResolvedValue({
      ok: false,
      error: { code: 'DELIVERY_ZONE_UNAVAILABLE', message: 'We do not deliver to this city yet' },
    });
    wrap(<DeliveryStep state={state} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole('radio', { name: /Cali Xasan/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('We do not deliver to this city yet');
    });
  });
});
