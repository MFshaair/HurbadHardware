import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const cancelMyOrder = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/orders/actions', () => ({
  cancelMyOrder: (...args: unknown[]) => cancelMyOrder(...args),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { CancelOrderButton } from '@/components/account/cancel-order-button';

describe('CancelOrderButton', () => {
  it('requires a reason and submits it', async () => {
    cancelMyOrder.mockResolvedValue({ ok: true, data: { status: 'CANCELLED' } });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CancelOrderButton orderNumber="HH-260910-ABCDE" />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    const confirm = screen.getByRole('button', { name: 'Confirm cancellation' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason'), 'Changed my mind');
    await userEvent.click(confirm);
    await waitFor(() => {
      expect(cancelMyOrder).toHaveBeenCalledWith({
        orderNumber: 'HH-260910-ABCDE',
        reason: 'Changed my mind',
      });
    });
  });
});
