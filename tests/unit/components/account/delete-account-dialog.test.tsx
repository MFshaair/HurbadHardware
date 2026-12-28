import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const requestAccountDeletion = vi.fn<(...args: unknown[]) => unknown>();
const signOutAction = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  requestAccountDeletion: (...args: unknown[]) => requestAccountDeletion(...args),
}));
vi.mock('@/features/auth/actions', () => ({
  signOutAction: (...args: unknown[]) => signOutAction(...args),
}));

import { DeleteAccountDialog } from '@/components/account/delete-account-dialog';

describe('DeleteAccountDialog', () => {
  it('requires typing DELETE, then requests deletion and signs the user out', async () => {
    requestAccountDeletion.mockResolvedValue({ ok: true, data: undefined });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <DeleteAccountDialog scrubAt={null} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const confirm = screen.getByRole('button', { name: 'Delete account' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await userEvent.click(confirm);
    await waitFor(() => {
      expect(requestAccountDeletion).toHaveBeenCalledWith({ confirm: true });
    });
    expect(signOutAction).toHaveBeenCalled();
  });

  it('shows the pending state and the cancel hint when deletion is already scheduled', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <DeleteAccountDialog scrubAt="2026-10-10T00:00:00.000Z" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Your account is scheduled for deletion');
    expect(screen.queryByRole('button', { name: 'Delete my account' })).not.toBeInTheDocument();
  });
});
