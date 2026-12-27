'use client';

import { useTransition } from 'react';
import Image from 'next/image';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/catalog/quantity-stepper';
import { Link } from '@/lib/i18n/navigation';
import { formatMoney } from '@/lib/money';
import { removeCartLine, updateCartLine } from '@/features/cart/actions';
import type { ActionResult } from '@/lib/errors';
import type { CartDTO, CartLineDTO } from '@/features/cart';
import { setCartSummary } from './cart-store';

export function CartLine({
  line,
  onChange,
  compact = false,
}: {
  line: CartLineDTO;
  onChange: (dto: CartDTO) => void;
  compact?: boolean;
}) {
  const t = useTranslations('cart');
  const tErrors = useTranslations('errors');
  const [pending, startTransition] = useTransition();

  function apply(run: () => Promise<ActionResult<CartDTO>>): void {
    startTransition(async () => {
      const result = await run();
      if (result.ok) {
        setCartSummary({ itemCount: result.data.itemCount, total: result.data.totals.total });
        onChange(result.data);
      } else {
        toast.error(tErrors(result.error.code));
      }
    });
  }

  return (
    <li className="flex gap-3 py-4" data-testid="cart-line" data-line-id={line.id}>
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md bg-soft dark:bg-night-3">
        {line.image && (
          <Image src={line.image.url} alt={line.image.alt} fill sizes="80px" className="object-contain" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <Link
          href={`/p/${line.productSlug}`}
          className="line-clamp-2 font-medium text-ink hover:underline dark:text-on-dark"
        >
          {line.name}
        </Link>
        {line.variantLabel.length > 0 && (
          <p className="text-sm text-ink-2 dark:text-on-dark-2">{line.variantLabel}</p>
        )}
        <p className="mt-1 text-sm font-semibold text-ink dark:text-on-dark">
          {formatMoney(line.unitPrice.price)}
        </p>

        {line.stockIssue === 'OUT' && <p className="mt-1 text-sm text-danger">{t('warnings.stockOut')}</p>}
        {line.stockIssue === 'REDUCED' && (
          <p className="mt-1 text-sm text-warning">{t('warnings.stockReduced')}</p>
        )}
        {line.priceChanged && <p className="mt-1 text-sm text-warning">{t('warnings.priceChanged')}</p>}

        <div className="mt-2 flex items-center gap-2">
          <QuantityStepper
            value={line.quantity}
            max={Math.max(1, Math.min(line.availableQty, 50))}
            disabled={pending || line.stockIssue === 'OUT'}
            onChange={(quantity) => {
              apply(() => updateCartLine({ lineId: line.id, quantity }));
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('remove')}
            disabled={pending}
            onClick={() => {
              apply(() => removeCartLine({ lineId: line.id }));
            }}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      {!compact && (
        <div className="shrink-0 text-right font-display font-semibold text-ink dark:text-on-dark">
          {formatMoney(line.lineTotal)}
        </div>
      )}
    </li>
  );
}
