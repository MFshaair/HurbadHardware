import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { CheckoutStepper } from '@/components/checkout/CheckoutStepper';

const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );
const panels = ['<contact/>', '<delivery/>', '<payment/>', '<review/>'].map((t) => <div key={t}>{t}</div>);

describe('CheckoutStepper', () => {
  it('renders the four step labels and marks the current one', () => {
    wrap(
      <CheckoutStepper current={2} completed={1} onEdit={vi.fn()}>
        {panels}
      </CheckoutStepper>,
    );
    for (const label of ['Contact', 'Delivery', 'Payment', 'Review'])
      expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delivery/ })).toHaveAttribute('aria-current', 'step');
  });

  it('shows only the current step body', () => {
    wrap(
      <CheckoutStepper current={1} completed={0} onEdit={vi.fn()}>
        {panels}
      </CheckoutStepper>,
    );
    expect(screen.getByText('<contact/>')).toBeVisible();
    expect(screen.queryByText('<payment/>')).not.toBeInTheDocument();
  });

  it('lets the user jump back to a completed step but not forward to a locked one', async () => {
    const onEdit = vi.fn();
    wrap(
      <CheckoutStepper current={3} completed={2} onEdit={onEdit}>
        {panels}
      </CheckoutStepper>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Contact/ }));
    expect(onEdit).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: /Review/ })).toBeDisabled();
  });
});
