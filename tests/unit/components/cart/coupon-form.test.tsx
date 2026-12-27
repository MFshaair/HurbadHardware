import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { CouponForm } from '@/components/cart/coupon-form';
import messages from '../../../../messages/en.json';

const applyCoupon = vi.fn();
const removeCoupon = vi.fn();
vi.mock('@/features/cart/actions', () => ({
  applyCoupon: (raw: unknown): unknown => applyCoupon(raw),
  removeCoupon: (raw: unknown): unknown => removeCoupon(raw),
}));

const CART = { id: 'c1', lines: [], itemCount: 0, warnings: [], totals: { couponCode: 'WELCOME10' } };

function renderForm(couponCode: string | null, onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CouponForm couponCode={couponCode} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe('CouponForm', () => {
  beforeEach(() => {
    applyCoupon.mockReset();
    removeCoupon.mockReset();
    cleanup();
  });

  it('submits the trimmed, upper-cased code and passes the new cart up', async () => {
    applyCoupon.mockResolvedValue({ ok: true, data: CART });
    const onChange = renderForm(null);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Coupon code'), '  welcome10 ');
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => {
      expect(applyCoupon).toHaveBeenCalledWith({ code: 'WELCOME10' });
    });
    expect(onChange).toHaveBeenCalledWith(CART);
  });

  it('does not submit an empty code', async () => {
    renderForm(null);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(applyCoupon).not.toHaveBeenCalled();
  });

  it('renders the specific error message from the error code and clears it on retry', async () => {
    applyCoupon.mockResolvedValueOnce({ ok: false, error: { code: 'COUPON_EXPIRED', message: 'x' } });
    renderForm(null);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Coupon code'), 'OLD');
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(messages.errors.COUPON_EXPIRED);

    applyCoupon.mockResolvedValueOnce({ ok: true, data: CART });
    await user.clear(screen.getByLabelText('Coupon code'));
    await user.type(screen.getByLabelText('Coupon code'), 'NEW');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('shows the applied code with a remove button and calls removeCoupon', async () => {
    removeCoupon.mockResolvedValue({ ok: true, data: { ...CART, totals: { couponCode: null } } });
    const onChange = renderForm('WELCOME10');
    const user = userEvent.setup();

    expect(screen.getByText('WELCOME10')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove coupon' }));

    await waitFor(() => {
      expect(removeCoupon).toHaveBeenCalledWith({});
    });
    expect(onChange).toHaveBeenCalled();
  });

  it('disables the apply button while the action is pending', async () => {
    applyCoupon.mockImplementation(() => new Promise(() => undefined));
    renderForm(null);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Coupon code'), 'ABC');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Apply/ })).toBeDisabled();
    });
  });
});
