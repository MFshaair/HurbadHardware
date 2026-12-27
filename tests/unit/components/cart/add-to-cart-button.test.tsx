import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { AddToCartButton } from '@/components/cart/add-to-cart-button';
import { getCartSummarySnapshot, resetCartStore } from '@/components/cart/cart-store';
import messages from '../../../../messages/en.json';

const addToCart = vi.fn();
vi.mock('@/features/cart/actions', () => ({ addToCart: (raw: unknown): unknown => addToCart(raw) }));
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    error: (m: string): void => {
      toastError(m);
    },
  },
}));

function renderButton(props: Partial<React.ComponentProps<typeof AddToCartButton>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AddToCartButton variantId="v1" quantity={1} availability="IN_STOCK" {...props} />
    </NextIntlClientProvider>,
  );
}

const OK = {
  ok: true,
  data: {
    id: 'c1',
    lines: [],
    itemCount: 1,
    warnings: [],
    totals: { total: { amount: 100, currency: 'USD' } },
  },
};

describe('AddToCartButton', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetCartStore({ itemCount: 0, total: { amount: 0, currency: 'USD' } });
    addToCart.mockReset();
    toastError.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders the idle label', () => {
    renderButton();
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  });

  it('is disabled and labelled out of stock when availability is OUT_OF_STOCK', () => {
    renderButton({ availability: 'OUT_OF_STOCK' });
    expect(screen.getByRole('button', { name: 'Out of stock' })).toBeDisabled();
  });

  it('bumps the badge optimistically before the action resolves', async () => {
    let resolve!: (v: unknown) => void;
    addToCart.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderButton({ quantity: 2 });

    await user.click(screen.getByRole('button'));
    expect(getCartSummarySnapshot().itemCount).toBe(2);

    resolve({ ...OK, data: { ...OK.data, itemCount: 2 } });
    await waitFor(() => {
      expect(getCartSummarySnapshot().itemCount).toBe(2);
    });
  });

  it('shows "Added" for 1.5 s then returns to the idle label', async () => {
    addToCart.mockResolvedValue(OK);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderButton();

    await user.click(screen.getByRole('button'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Added/ })).toBeInTheDocument();
    });

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add to cart' })).toBeInTheDocument();
    });
  });

  it('calls the action with the variant id and quantity exactly once per click', async () => {
    addToCart.mockResolvedValue(OK);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderButton({ variantId: 'v-42', quantity: 3 });
    await user.click(screen.getByRole('button'));
    await waitFor(() => {
      expect(addToCart).toHaveBeenCalledTimes(1);
    });
    expect(addToCart).toHaveBeenCalledWith({ variantId: 'v-42', quantity: 3 });
  });

  it('rolls the optimistic bump back and toasts the translated error on failure', async () => {
    addToCart.mockResolvedValue({ ok: false, error: { code: 'STOCK_INSUFFICIENT', message: 'nope' } });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderButton({ quantity: 2 });

    await user.click(screen.getByRole('button'));
    await waitFor(() => {
      expect(getCartSummarySnapshot().itemCount).toBe(0);
    });
    expect(toastError).toHaveBeenCalledWith(messages.errors.STOCK_INSUFFICIENT);
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  });

  it('ignores a second click while the first is pending', async () => {
    addToCart.mockImplementation(() => new Promise(() => undefined));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderButton();
    const button = screen.getByRole('button');
    await user.click(button);
    await user.click(button);
    expect(addToCart).toHaveBeenCalledTimes(1);
  });
});
