import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';
import type { LoyaltySummaryDTO } from '@/features/loyalty';
import { LoyaltyLedger } from '@/components/account/loyalty-ledger';

const summary: LoyaltySummaryDTO = {
  balance: 1299,
  expiringSoon: [{ points: 300, at: '2026-11-01T00:00:00.000Z' }],
  ledger: [
    {
      id: '1',
      type: 'EARN',
      points: 1299,
      orderNumber: 'HH-260910-ABCDE',
      note: null,
      expiresAt: '2027-09-10T00:00:00.000Z',
      createdAt: '2026-09-10T00:00:00.000Z',
    },
    {
      id: '2',
      type: 'REDEEM',
      points: -200,
      orderNumber: 'HH-260911-FGHIJ',
      note: null,
      expiresAt: null,
      createdAt: '2026-09-11T00:00:00.000Z',
    },
  ],
};

describe('LoyaltyLedger', () => {
  it('shows the balance, the redemption value, the expiry warning and every ledger row', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LoyaltyLedger summary={summary} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('1299')).toBeInTheDocument();
    expect(screen.getByText(/\$12\.99/)).toBeInTheDocument();
    expect(screen.getByText(/300 points expire/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('+1299')).toBeInTheDocument();
    expect(screen.getByText('−200')).toBeInTheDocument();
  });

  it('shows the empty state with no ledger rows', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LoyaltyLedger summary={{ balance: 0, expiringSoon: [], ledger: [] }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('No points yet')).toBeInTheDocument();
  });
});
