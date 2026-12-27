import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import messages from '../../../../messages/en.json';
import type { OrderSummaryDTO } from '@/features/orders';

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

import { OrderList } from '@/components/account/order-list';

const order: OrderSummaryDTO = {
  orderNumber: 'HH-260910-ABCDE',
  status: 'SHIPPED',
  createdAt: '2026-02-01T10:00:00.000Z',
  total: { amount: 129_900, currency: 'USD' },
  itemCount: 2,
  firstItemName: 'Galaxy S25',
  firstItemImageUrl: null,
  canCancel: false,
};

describe('OrderList', () => {
  it('renders a row per order linking to the detail page', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <OrderList orders={[order]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('link', { name: /HH-260910-ABCDE/ })).toHaveAttribute(
      'href',
      '/account/orders/HH-260910-ABCDE',
    );
    expect(screen.getByText('Shipped')).toBeInTheDocument();
    expect(screen.getByText('$1,299.00')).toBeInTheDocument();
  });

  it('renders the empty state with a shop link', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <OrderList orders={[]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('You have not placed an order yet.')).toBeInTheDocument();
  });
});
