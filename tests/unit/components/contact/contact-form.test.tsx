import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { ContactForm } from '@/components/contact/contact-form';

const submitMock = vi.fn(async (_raw: unknown) => ({ ok: true as const, data: undefined }));
vi.mock('@/features/contact', () => ({
  submitContact: (raw: unknown) => submitMock(raw),
}));

function renderForm() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ContactForm country="SO" />
    </NextIntlClientProvider>,
  );
}

describe('ContactForm', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends the form with the normalised phone number', async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText(en.contact.name), 'Ayaan Hersi');
    await userEvent.type(screen.getByLabelText(en.contact.phone), '612345678');
    await userEvent.type(screen.getByLabelText(en.contact.subject), 'Warranty question');
    await userEvent.type(
      screen.getByLabelText(en.contact.message),
      'Is the official warranty valid in Kenya?',
    );
    await userEvent.click(screen.getByRole('button', { name: en.contact.send }));

    await waitFor(() => {
      expect(submitMock).toHaveBeenCalledOnce();
    });
    expect(submitMock.mock.calls[0]?.[0]).toMatchObject({
      name: 'Ayaan Hersi',
      phone: '+252612345678',
      subject: 'Warranty question',
    });
  });

  it('shows the success message and clears the form', async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText(en.contact.name), 'Ayaan Hersi');
    await userEvent.type(screen.getByLabelText(en.contact.phone), '612345678');
    await userEvent.type(screen.getByLabelText(en.contact.subject), 'Hi there');
    await userEvent.type(screen.getByLabelText(en.contact.message), 'A message long enough to pass.');
    await userEvent.click(screen.getByRole('button', { name: en.contact.send }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(en.contact.success);
    });
    expect(screen.getByLabelText(en.contact.message)).toHaveValue('');
  });

  it('surfaces a server error without clearing the message', async () => {
    submitMock.mockResolvedValueOnce({
      ok: false,
      error: { code: 'BOT_CHECK_FAILED', message: 'BotID rejected' },
    } as never);
    renderForm();
    await userEvent.type(screen.getByLabelText(en.contact.name), 'Ayaan Hersi');
    await userEvent.type(screen.getByLabelText(en.contact.phone), '612345678');
    await userEvent.type(screen.getByLabelText(en.contact.subject), 'Hi there');
    await userEvent.type(screen.getByLabelText(en.contact.message), 'A message long enough to pass.');
    await userEvent.click(screen.getByRole('button', { name: en.contact.send }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByLabelText(en.contact.message)).toHaveValue('A message long enough to pass.');
  });

  it('keeps the submit button disabled until the phone number is valid', async () => {
    renderForm();
    expect(screen.getByRole('button', { name: en.contact.send })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(en.contact.phone), '612345678');
    expect(screen.getByRole('button', { name: en.contact.send })).toBeEnabled();
  });
});
