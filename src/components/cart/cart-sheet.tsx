'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Link } from '@/lib/i18n/navigation';
import type { CartDTO } from '@/features/cart';
import { CartLine } from './cart-line';
import { CartSummary } from './cart-summary';

export function CartSheet({
  open,
  onOpenChange,
  cart,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: CartDTO;
  onChange: (dto: CartDTO) => void;
}) {
  const t = useTranslations('cart');

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t('title')}</SheetTitle>
        </SheetHeader>

        {cart.lines.length === 0 ? (
          <p className="mt-8 text-center text-ink-2 dark:text-on-dark-2">{t('empty.title')}</p>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-hairline overflow-y-auto dark:divide-hairline-dark">
              {cart.lines.map((line) => (
                <CartLine key={line.id} line={line} onChange={onChange} compact />
              ))}
            </ul>
            <div className="space-y-3 border-t border-hairline pt-4 dark:border-hairline-dark">
              <CartSummary totals={cart.totals} itemCount={cart.itemCount} />
              <Button asChild size="lg" className="w-full">
                <Link href="/checkout">{t('checkout')}</Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                className="w-full"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                <Link href="/cart">{t('title')}</Link>
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
