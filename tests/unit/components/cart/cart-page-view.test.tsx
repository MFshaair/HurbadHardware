import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { CartPageView } from '@/components/cart/cart-page-view';
import type { CartDTO } from '@/features/cart';
import messages from '../../../../messages/en.json';

vi.mock('@/features/cart/actions', () => ({
  applyCoupon: vi.fn(),
  removeCoupon: vi.fn(),
  updateCartLine: vi.fn(),
  removeCartLine: vi.fn(),
}));

const usd = (amount: number) => ({ amount, currency: 'USD' as const });

const CART: CartDTO = {
  id: 'c1',
  itemCount: 2,
  warnings: ['priceChanged'],
  lines: [
    {
      id: 'l1',
      variantId: 'v1',
      productSlug: 'phone-x',
      name: 'Phone X',
      variantLabel: 'Black / 256 GB',
      image: null,
      quantity: 2,
      unitPrice: { price: usd(100_000), compareAt: null, usdCents: 100_000, promotion: null },
      lineTotal: usd(200_000),
      availableQty: 5,
      priceChanged: true,
      stockIssue: 'NONE',
    },
  ],
  totals: {
    subtotal: usd(200_000),
    discount: usd(0),
    loyaltyDiscount: usd(0),
    shipping: null,
    tax: usd(0),
    total: usd(200_000),
    currency: 'USD',
    couponCode: null,
    loyaltyPointsRedeemed: 0,
    freeShippingRemaining: null,
  },
};

function renderView(cart: CartDTO) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CartPageView initialCart={cart} />
    </NextIntlClientProvider>,
  );
}

describe('CartPageView', () => {
  it('renders lines, the summary total and a checkout link', () => {
    renderView(CART);
    expect(screen.getByText('Phone X')).toBeInTheDocument();
    expect(screen.getByTestId('cart-total')).toHaveTextContent('$2,000.00');
    expect(screen.getByRole('link', { name: 'Checkout' })).toHaveAttribute('href', '/en/checkout');
  });

  it('surfaces cart-level warnings once, not per line', () => {
    renderView(CART);
    expect(screen.getAllByText(messages.cart.warnings.priceChanged)).toHaveLength(2); // one banner + one line note
  });

  it('renders the empty state when there are no lines', () => {
    renderView({ ...CART, lines: [], itemCount: 0 });
    expect(screen.getByText(messages.cart.empty.title)).toBeInTheDocument();
    expect(screen.queryByTestId('cart-line')).not.toBeInTheDocument();
  });

  it('adopts a fresh initialCart when the server re-renders with a new currency', () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CartPageView initialCart={CART} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('cart-total')).toHaveTextContent('$2,000.00');

    const kesCart: CartDTO = {
      ...CART,
      totals: { ...CART.totals, currency: 'KES', total: { amount: 258_000, currency: 'KES' } },
    };
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <CartPageView initialCart={kesCart} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('cart-total')).toHaveTextContent('KSh 2,580');
  });
});
