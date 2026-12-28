import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';
import { ReviewSummary } from '@/components/reviews/review-summary';

describe('ReviewSummary', () => {
  it('renders the average, the total and a labelled bar per star level', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ReviewSummary summary={{ avg: 4.5, total: 8, counts: { '1': 0, '2': 0, '3': 1, '4': 2, '5': 5 } }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('8 reviews')).toBeInTheDocument();
    const bars = screen.getAllByRole('meter');
    expect(bars).toHaveLength(5);
    expect(bars[0]).toHaveAttribute('aria-valuenow', '5');
    expect(bars[0]).toHaveAccessibleName('5 stars');
  });

  it('renders zeroed bars with no reviews', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ReviewSummary summary={{ avg: 0, total: 0, counts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('No reviews yet')).toBeInTheDocument();
  });
});
