import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const requestPhoneChange = vi.fn<(...args: unknown[]) => unknown>();
const confirmPhoneChange = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  requestPhoneChange: (...args: unknown[]) => requestPhoneChange(...args),
  confirmPhoneChange: (...args: unknown[]) => confirmPhoneChange(...args),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { PhoneChangeDialog } from '@/components/account/phone-change-dialog';

describe('PhoneChangeDialog', () => {
  it('sends a code to the new number, then confirms it', async () => {
    requestPhoneChange.mockResolvedValue({ ok: true, data: { channelUsed: 'SMS' } });
    confirmPhoneChange.mockResolvedValue({ ok: true, data: { phone: '+252612349999' } });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PhoneChangeDialog currentPhone="+252612345678" country="SO" />
      </NextIntlClientProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Change phone' }));
    await userEvent.type(screen.getByLabelText('New phone number'), '612349999');
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }));

    await waitFor(() => {
      expect(requestPhoneChange).toHaveBeenCalledWith({ phone: '+252612349999' });
    });

    const digits = screen.getAllByLabelText(/New phone number \d/);
    for (const [i, digit] of digits.entries()) {
      await userEvent.type(digit, String((i + 1) % 10));
    }

    await waitFor(() => {
      expect(confirmPhoneChange).toHaveBeenCalledWith(expect.objectContaining({ phone: '+252612349999' }));
    });
  });
});
