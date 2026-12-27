import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const { setCartCurrency, refresh } = vi.hoisted(() => ({
  setCartCurrency: vi.fn(async () => ({
    ok: true as const,
    data: { itemCount: 1, totals: { total: { amount: 100, currency: 'KES' } } },
  })),
  refresh: vi.fn(),
}));
vi.mock('@/features/cart/actions', () => ({ setCartCurrency }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

import { CurrencySwitcher } from '@/components/layout/currency-switcher';
import { getCartSummarySnapshot, resetCartStore } from '@/components/cart/cart-store';

describe('CurrencySwitcher', () => {
  it('lists all six currencies from 07 §3', () => {
    render(<CurrencySwitcher current="USD" />);
    for (const code of ['USD', 'SOS', 'KES', 'ETB', 'DJF', 'UGX']) {
      expect(screen.getByRole('option', { name: new RegExp(code) })).toBeInTheDocument();
    }
  });

  it('calls setCartCurrency, updates the cart summary and refreshes on change', async () => {
    resetCartStore({ itemCount: 0, total: { amount: 0, currency: 'USD' } });
    render(<CurrencySwitcher current="USD" />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'common.currency' }), 'KES');
    expect(setCartCurrency).toHaveBeenCalledWith({ currency: 'KES' });
    expect(getCartSummarySnapshot()).toMatchObject({ itemCount: 1, total: { amount: 100, currency: 'KES' } });
    expect(refresh).toHaveBeenCalled();
  });
});
