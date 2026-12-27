import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const updateProfile = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/users/actions', () => ({
  updateProfile: (...args: unknown[]) => updateProfile(...args),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { NotificationPrefsForm } from '@/components/account/notification-prefs-form';

const user = {
  id: 'u1',
  name: 'Cabdi',
  email: 'cabdi@example.com',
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

describe('NotificationPrefsForm', () => {
  it('toggles a channel and saves the new preference', async () => {
    updateProfile.mockResolvedValue({ ok: true, data: user });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <NotificationPrefsForm user={user} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole('switch', { name: 'WhatsApp' }));
    await waitFor(() => {
      expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ whatsappOptIn: false }));
    });
  });

  it('disables the WhatsApp and SMS switches when the user has no phone', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <NotificationPrefsForm user={{ ...user, phone: null }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('switch', { name: 'WhatsApp' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'SMS' })).toBeDisabled();
  });
});
