import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { ConfirmationActions } from '@/components/checkout/ConfirmationActions';
import type { OrderDetailDTO } from '@/features/orders';

const cancelMyOrder = vi.fn();
const refresh = vi.fn();
vi.mock('@/features/orders/actions', () => ({
  cancelMyOrder: (...a: unknown[]): unknown => cancelMyOrder(...a),
}));
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: (): unknown => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  Link: (p: { href: unknown; children: React.ReactNode }) => <a href={String(p.href)}>{p.children}</a>,
}));

const order = (over: Partial<OrderDetailDTO> = {}): OrderDetailDTO =>
  ({
    id: 'o1',
    orderNumber: 'HH-260910-ABCDE',
    status: 'CONFIRMED',
    createdAt: '2026-09-10T10:00:00.000Z',
    paidAt: '2026-09-10T10:01:00.000Z',
    currency: 'USD',
    totals: {
      subtotal: { amount: 10000, currency: 'USD' },
      discount: { amount: 0, currency: 'USD' },
      loyaltyDiscount: { amount: 0, currency: 'USD' },
      shipping: { amount: 300, currency: 'USD' },
      tax: { amount: 0, currency: 'USD' },
      total: { amount: 10300, currency: 'USD' },
      currency: 'USD',
      couponCode: null,
      loyaltyPointsRedeemed: 0,
    },
    items: [],
    fulfilment: { type: 'DELIVERY', address: { city: 'Mogadishu' } },
    payments: [],
    shipments: [],
    timeline: [],
    canCancel: true,
    invoiceUrl: '/api/invoices/o1',
    ...over,
  }) as unknown as OrderDetailDTO;

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

describe('ConfirmationActions', () => {
  beforeEach(() => {
    cancelMyOrder.mockReset();
    refresh.mockReset();
  });

  it('offers Track and Continue shopping, and the invoice link only when paid', () => {
    wrap(<ConfirmationActions order={order()} />);
    expect(screen.getByRole('link', { name: 'Track your order' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue shopping' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download invoice' })).toHaveAttribute(
      'href',
      '/api/invoices/o1',
    );
  });

  it('hides the invoice link while the order is unpaid', () => {
    wrap(<ConfirmationActions order={order({ paidAt: null, status: 'PENDING_PAYMENT' })} />);
    expect(screen.queryByRole('link', { name: 'Download invoice' })).not.toBeInTheDocument();
  });

  it('cancels after confirmation and refreshes', async () => {
    cancelMyOrder.mockResolvedValue({ ok: true, data: order({ status: 'CANCELLED', canCancel: false }) });
    wrap(<ConfirmationActions order={order()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel this order' }));
    await userEvent.type(screen.getByLabelText('Why are you cancelling?'), 'Ordered by mistake');
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    await waitFor(() => {
      expect(cancelMyOrder).toHaveBeenCalledWith({
        orderNumber: 'HH-260910-ABCDE',
        reason: 'Ordered by mistake',
      });
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('does not show the cancel button when canCancel is false', () => {
    wrap(<ConfirmationActions order={order({ canCancel: false, status: 'PROCESSING' })} />);
    expect(screen.queryByRole('button', { name: 'Cancel this order' })).not.toBeInTheDocument();
  });

  it('shows the server error when the cancellation is refused', async () => {
    cancelMyOrder.mockResolvedValue({
      ok: false,
      error: { code: 'ORDER_INVALID_TRANSITION', message: 'This order can no longer be cancelled' },
    });
    wrap(<ConfirmationActions order={order()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel this order' }));
    await userEvent.type(screen.getByLabelText('Why are you cancelling?'), 'Too slow');
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('no longer be cancelled');
    });
  });
});
