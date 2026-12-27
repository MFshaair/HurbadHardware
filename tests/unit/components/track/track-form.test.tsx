import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const trackOrderPublic = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/orders/actions', () => ({
  trackOrderPublic: (...args: unknown[]) => trackOrderPublic(...args),
}));

import { TrackForm } from '@/components/track/track-form';

const wrap = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <TrackForm defaultOrderNumber="" country="SO" />
    </NextIntlClientProvider>,
  );

describe('TrackForm', () => {
  it('submits the order number and phone and renders the timeline', async () => {
    trackOrderPublic.mockResolvedValue({
      ok: true,
      data: {
        orderNumber: 'HH-260910-ABCDE',
        status: 'SHIPPED',
        createdAt: '2026-02-01T10:00:00.000Z',
        maskedPhone: '+2526****678',
        timeline: [{ status: 'SHIPPED', at: '2026-02-02T10:00:00.000Z', note: null }],
        shipments: [],
        fulfilmentType: 'DELIVERY',
        itemCount: 1,
      },
    });
    wrap();
    await userEvent.type(screen.getByLabelText('Order number'), 'HH-260910-ABCDE');
    await userEvent.type(screen.getByLabelText('Phone'), '612345678');
    await userEvent.click(screen.getByRole('button', { name: 'Track order' }));
    await waitFor(() => {
      expect(trackOrderPublic).toHaveBeenCalledWith(
        expect.objectContaining({ orderNumber: 'HH-260910-ABCDE', phone: '+252612345678' }),
      );
    });
    expect(await screen.findByText('HH-260910-ABCDE')).toBeInTheDocument();
    // "Shipped" appears twice: once in the status badge, once in the timeline entry.
    expect(screen.getAllByText('Shipped').length).toBeGreaterThanOrEqual(2);
  });

  it('shows the localised error when the lookup fails', async () => {
    trackOrderPublic.mockResolvedValue({ ok: false, error: { code: 'ORDER_NOT_FOUND', message: 'x' } });
    wrap();
    await userEvent.type(screen.getByLabelText('Order number'), 'HH-1');
    await userEvent.type(screen.getByLabelText('Phone'), '612345678');
    await userEvent.click(screen.getByRole('button', { name: 'Track order' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not find that order.');
  });

  it('disables submit until the order number and a valid phone are entered', async () => {
    wrap();
    expect(screen.getByRole('button', { name: 'Track order' })).toBeDisabled();
  });
});
