import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';
import { OrderTimeline } from '@/components/orders/order-timeline';

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('OrderTimeline', () => {
  it('renders one entry per status in order with the current one marked', () => {
    wrap(
      <OrderTimeline
        current="SHIPPED"
        timeline={[
          { status: 'PENDING_PAYMENT', at: '2026-02-01T10:00:00.000Z', note: null },
          { status: 'CONFIRMED', at: '2026-02-01T10:05:00.000Z', note: null },
          { status: 'SHIPPED', at: '2026-02-02T09:00:00.000Z', note: 'Left the warehouse' },
        ]}
        shipments={[
          {
            carrier: 'DHL',
            trackingNumber: 'T1',
            trackingUrl: 'https://dhl/T1',
            events: [
              {
                status: 'IN_TRANSIT',
                description: null,
                location: 'Mogadishu',
                at: '2026-02-02T12:00:00.000Z',
              },
            ],
          },
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4); // 3 statuses + 1 shipment event
    expect(screen.getByText('Shipped').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Left the warehouse')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /T1/ })).toHaveAttribute('href', 'https://dhl/T1');
    expect(screen.getByText(/Mogadishu/)).toBeInTheDocument();
  });

  it('renders an empty state when there is no history yet', () => {
    wrap(<OrderTimeline current="PENDING_PAYMENT" timeline={[]} shipments={[]} />);
    expect(screen.getByText('No updates yet')).toBeInTheDocument();
  });
});
