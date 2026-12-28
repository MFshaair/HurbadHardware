import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const updateProfile = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  updateProfile: (...args: unknown[]) => updateProfile(...args),
}));
const toastSuccess = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('sonner', () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args) } }));

import { ProfileForm } from '@/components/account/profile-form';

const user = {
  id: 'u1',
  name: 'Old Name',
  email: 'old@example.com',
  phone: '+252612345678',
  locale: 'en' as const,
  currency: 'USD' as const,
  country: 'SO' as const,
  preferredChannel: 'WHATSAPP' as const,
  whatsappOptIn: true,
  smsOptIn: true,
  emailOptIn: true,
  deletionRequestedAt: null,
};

describe('ProfileForm', () => {
  it('submits the changed fields and shows a success toast', async () => {
    updateProfile.mockResolvedValue({ ok: true, data: { ...user, name: 'New Name' } });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ProfileForm user={user} />
      </NextIntlClientProvider>,
    );
    const nameInput = screen.getByLabelText('Name');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'New Name');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Name' }));
    });
    expect(toastSuccess).toHaveBeenCalled();
  });

  it('shows the localised error when the server rejects the save', async () => {
    updateProfile.mockResolvedValue({ ok: false, error: { code: 'EMAIL_ALREADY_USED', message: 'x' } });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ProfileForm user={user} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That email address is already registered.');
  });
});
