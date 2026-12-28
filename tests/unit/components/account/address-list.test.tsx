import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const deleteAddress = vi.fn<(...args: unknown[]) => unknown>();
const setDefaultAddress = vi.fn<(...args: unknown[]) => unknown>();
const upsertAddress = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  deleteAddress: (...args: unknown[]) => deleteAddress(...args),
  setDefaultAddress: (...args: unknown[]) => setDefaultAddress(...args),
  upsertAddress: (...args: unknown[]) => upsertAddress(...args),
}));

import { AddressList } from '@/components/account/address-list';

const address = {
  id: 'addr_1',
  label: 'Home',
  fullName: 'Cabdi Xasan',
  phone: '+252612345678',
  country: 'SO' as const,
  city: 'Mogadishu',
  district: 'Hodan',
  street: null,
  landmark: 'Near Peace Hotel',
  directions: null,
  isDefault: true,
};

describe('AddressList', () => {
  it('renders a card per address with its label and default badge', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AddressList initial={[address]} zones={[]} defaultCountry="SO" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('renders the empty state with no addresses', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AddressList initial={[]} zones={[]} defaultCountry="SO" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('No addresses yet')).toBeInTheDocument();
  });
});
