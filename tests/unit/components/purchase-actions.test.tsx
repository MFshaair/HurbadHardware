import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { PurchaseActions } from '@/components/catalog/purchase-actions';
vi.mock('@/components/compare/compare-button', () => ({ CompareButton: () => <button>Compare</button> }));
vi.mock('@/components/wishlist/wishlist-button', () => ({ WishlistButton: () => <button>Wishlist</button> }));
vi.mock('@/components/catalog/stock-alert-dialog', () => ({
  StockAlertDialog: () => <button>Notify me</button>,
}));
vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('PurchaseActions', () => {
  it('uses the configured support number and includes product context for an out-of-stock variant', async () => {
    render(
      <NextIntlClientProvider
        locale="en"
        messages={{
          catalog: {
            whatsappMessage: 'Ask about {name} ({variant}): {url}',
            askOnWhatsApp: 'Ask on WhatsApp',
          },
          assistant: { askAboutProduct: 'Ask AI about this product' },
        }}
      >
        <PurchaseActions
          productId="p1"
          variantId="v1"
          quantity={1}
          availability="OUT_OF_STOCK"
          productSlug="phone"
          productName="Phone"
          variantLabel="Blue"
          categoryPath="phones"
          inWishlist={false}
          supportWhatsapp="+252611111111"
          productUrl="https://example.com/en/p/phone"
        />
      </NextIntlClientProvider>,
    );
    // `StockAlertDialog` is `next/dynamic`-wrapped (Task 19/24: keeps the Radix `Dialog` runtime
    // out of every product-page visitor's initial JS), so it only appears once the lazy chunk
    // resolves.
    expect(await screen.findByRole('button', { name: 'Notify me' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Ask on WhatsApp' });
    expect(link).toHaveAttribute('href', expect.stringContaining('https://wa.me/252611111111?text='));
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(
      'Ask about Phone (Blue): https://example.com/en/p/phone',
    );
    expect(screen.getByRole('link', { name: 'Ask AI about this product' })).toHaveAttribute(
      'href',
      '/assistant?product=phone',
    );
  });
});
