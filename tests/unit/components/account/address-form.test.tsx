import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const upsertAddress = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  upsertAddress: (...args: unknown[]) => upsertAddress(...args),
}));

import { AddressForm } from '@/components/account/address-form';

const zones = [
  { country: 'SO' as const, city: 'Mogadishu' },
  { country: 'SO' as const, city: 'Hargeisa' },
];

describe('AddressForm', () => {
  it('submits a new address with a normalised E.164 phone', async () => {
    const saved = [
      {
        id: 'addr_1',
        label: null,
        fullName: 'Cabdi Xasan',
        phone: '+252612345678',
        country: 'SO' as const,
        city: 'Mogadishu',
        district: null,
        street: null,
        landmark: null,
        directions: null,
        isDefault: true,
      },
    ];
    upsertAddress.mockResolvedValue({ ok: true, data: saved });
    const onSaved = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AddressForm zones={zones} defaultCountry="SO" onSaved={onSaved} />
      </NextIntlClientProvider>,
    );

    await userEvent.type(screen.getByLabelText('Full name'), 'Cabdi Xasan');
    await userEvent.type(screen.getByLabelText('Phone'), '612345678');
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Mogadishu');
    await userEvent.click(screen.getByRole('button', { name: 'Save address' }));

    await waitFor(() => {
      expect(upsertAddress).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Cabdi Xasan',
          phone: '+252612345678',
          city: 'Mogadishu',
        }),
      );
    });
    expect(onSaved).toHaveBeenCalledWith(saved);
  });

  it('shows the localised error when the server rejects the save', async () => {
    upsertAddress.mockResolvedValue({ ok: false, error: { code: 'NOT_FOUND', message: 'x' } });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AddressForm zones={zones} defaultCountry="SO" onSaved={vi.fn()} />
      </NextIntlClientProvider>,
    );

    await userEvent.type(screen.getByLabelText('Full name'), 'Cabdi Xasan');
    await userEvent.type(screen.getByLabelText('Phone'), '612345678');
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Mogadishu');
    await userEvent.click(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not find what you were looking for.',
    );
  });
});
