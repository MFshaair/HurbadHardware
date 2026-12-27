'use client';

import { ShoppingCartIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';
import { useCartSummary } from '@/components/cart/cart-store';

export function CartButton() {
  const t = useTranslations('nav');
  const { itemCount } = useCartSummary();

  return (
    <Link
      href="/cart"
      aria-label={t('cartItems', { count: itemCount })}
      className="relative inline-flex size-11 items-center justify-center rounded-full hover:bg-accent"
    >
      <ShoppingCartIcon aria-hidden className="size-5" />
      {itemCount > 0 && (
        <span
          data-testid="cart-badge-count"
          className="text-accent-ink absolute top-1 right-1 min-w-5 rounded-full bg-accent px-1 text-center text-xs font-semibold"
        >
          {itemCount > 99 ? '99+' : itemCount}
        </span>
      )}
      <span className="sr-only">{t('cart')}</span>
    </Link>
  );
}
