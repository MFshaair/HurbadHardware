'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addToCart } from '@/features/cart/actions';
import type { CartDTO } from '@/features/cart';
import type { Availability } from '@/features/catalog/dto';
import { bumpOptimistic, setCartSummary } from './cart-store';

const ADDED_MS = 1500;

export function AddToCartButton({
  variantId,
  quantity = 1,
  availability,
  size = 'md',
  className,
  onAdded,
}: {
  variantId: string;
  quantity?: number;
  availability: Availability;
  size?: 'md' | 'lg';
  className?: string;
  onAdded?: (dto: CartDTO) => void;
}) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const [pending, startTransition] = useTransition();
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const outOfStock = availability === 'OUT_OF_STOCK';
  const disabled = outOfStock || pending;

  function handleClick(): void {
    if (disabled) return;
    bumpOptimistic(quantity);
    startTransition(async () => {
      const result = await addToCart({ variantId, quantity });
      if (result.ok) {
        setCartSummary({ itemCount: result.data.itemCount, total: result.data.totals.total });
        setAdded(true);
        onAdded?.(result.data);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          setAdded(false);
        }, ADDED_MS);
      } else {
        bumpOptimistic(-quantity);
        toast.error(tErrors(result.error.code));
      }
    });
  }

  const label = outOfStock ? t('outOfStock') : added ? t('added') : pending ? t('adding') : t('addToCart');

  return (
    <Button
      type="button"
      size={size}
      className={className}
      disabled={disabled}
      aria-live="polite"
      onClick={handleClick}
    >
      {added ? <Check aria-hidden /> : <ShoppingBag aria-hidden />}
      {label}
    </Button>
  );
}
