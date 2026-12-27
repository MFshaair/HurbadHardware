import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import messages from '../../../../messages/en.json';

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/account/orders',
}));

import { AccountNav } from '@/components/account/account-nav';

describe('AccountNav', () => {
  it('renders every account section and marks the active one', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AccountNav />
      </NextIntlClientProvider>,
    );
    for (const label of [
      'Overview',
      'Orders',
      'Addresses',
      'Wishlist',
      'Loyalty',
      'Notifications',
      'Settings',
    ]) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
  });
});
