import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { ContactStep } from '@/components/checkout/ContactStep';

const saveCheckoutContact = vi.fn();
vi.mock('@/features/checkout/actions', () => ({
  saveCheckoutContact: (...a: unknown[]): unknown => saveCheckoutContact(...a),
}));
vi.mock('@/components/layout/store-context', () => ({
  useStore: () => ({ locale: 'en', currency: 'USD', country: 'SO', userId: null }),
}));

const session = {
  step: 1 as const,
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  whatsappOptIn: true,
  fulfilmentType: 'DELIVERY' as const,
  address: null,
  pickupWarehouseId: null,
  deliveryZoneId: null,
  paymentMethod: null,
  loyaltyPointsToRedeem: 0,
  notes: null,
  chargeCurrency: 'USD' as const,
  chargeTotal: null,
};
const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('ContactStep', () => {
  beforeEach(() => saveCheckoutContact.mockReset());

  it('has the WhatsApp opt-in checked by default (06 §6)', () => {
    wrap(<ContactStep session={session} onSaved={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: /WhatsApp/ })).toBeChecked();
  });

  it('submits name, phone and opt-in and reports the new state', async () => {
    const onSaved = vi.fn();
    saveCheckoutContact.mockResolvedValue({ ok: true, data: { session: { ...session, step: 2 } } });
    wrap(<ContactStep session={session} onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText('Full name'), 'Cali Xasan');
    await userEvent.type(screen.getByLabelText('Phone number'), '+252612345678');
    await userEvent.click(screen.getByRole('button', { name: 'Continue to delivery' }));
    await waitFor(() => {
      expect(saveCheckoutContact).toHaveBeenCalledWith({
        name: 'Cali Xasan',
        phone: '+252612345678',
        email: undefined,
        whatsappOptIn: true,
      });
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('shows the server error message and does not call onSaved', async () => {
    const onSaved = vi.fn();
    saveCheckoutContact.mockResolvedValue({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Phone is invalid',
        fieldErrors: { phone: ['PHONE_INVALID'] },
      },
    });
    wrap(<ContactStep session={session} onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText('Full name'), 'Cali Xasan');
    // PhoneInput only ever reports a validated E.164 string or null — it cannot carry a raw
    // invalid value through to submission, so a fully valid number is typed here and the
    // server mock is the one that rejects it (e.g. a blocklisted number), matching what this
    // component can actually produce.
    await userEvent.type(screen.getByLabelText('Phone number'), '+252612345678');
    await userEvent.click(screen.getByRole('button', { name: 'Continue to delivery' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Phone is invalid');
    });
    expect(onSaved).not.toHaveBeenCalled();
  });
});
