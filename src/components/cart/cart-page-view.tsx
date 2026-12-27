'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/layout/empty-state';
import { Link } from '@/lib/i18n/navigation';
import type { CartDTO } from '@/features/cart';
import { CartLine } from './cart-line';
import { CartSummary } from './cart-summary';
import { CouponForm } from './coupon-form';

export function CartPageView({ initialCart }: { initialCart: CartDTO }) {
  const t = useTranslations('cart');
  const [cart, setCart] = useState(initialCart);

  // A server re-render (e.g. router.refresh() after a currency switch) passes a fresh
  // initialCart; adopt it, since useState's initial value is otherwise only read once.
  useEffect(() => {
    setCart(initialCart);
  }, [initialCart]);

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        title={t('empty.title')}
        description={t('empty.description')}
        action={
          <Button asChild>
            <Link href="/">{t('empty.cta')}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div>
        {cart.warnings.length > 0 && (
          <div
            role="status"
            className="mb-4 space-y-1 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm text-warning dark:bg-warning/30"
          >
            {cart.warnings.map((key) => (
              <p key={key}>{t(`warnings.${key}` as 'warnings.priceChanged')}</p>
            ))}
          </div>
        )}
        <ul className="divide-y divide-hairline dark:divide-hairline-dark">
          {cart.lines.map((line) => (
            <CartLine key={line.id} line={line} onChange={setCart} />
          ))}
        </ul>
      </div>

      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <CouponForm couponCode={cart.totals.couponCode} onChange={setCart} />
        <CartSummary totals={cart.totals} itemCount={cart.itemCount}>
          <div className="mt-4 space-y-2">
            <Button asChild size="lg" className="w-full">
              <Link href="/checkout">{t('checkout')}</Link>
            </Button>
            <Button asChild variant="ghost" className="w-full">
              <Link href="/">{t('continueShopping')}</Link>
            </Button>
          </div>
        </CartSummary>
      </div>
    </div>
  );
}
