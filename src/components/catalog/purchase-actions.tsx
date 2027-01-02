'use client';

import { MessageCircle } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { AskAiButton } from '@/components/assistant/ask-ai-button';
import { CompareButton } from '@/components/compare/compare-button';
import { AddToCartButton } from '@/components/cart/add-to-cart-button';
import { WishlistButton } from '@/components/wishlist/wishlist-button';
import { Button } from '@/components/ui/button';
import type { Availability } from '@/features/catalog/dto';

/**
 * `StockAlertDialog` (its trigger button too, not only its `Dialog`) only ever renders for an
 * out-of-stock variant, so it — and the Radix `Dialog` runtime it needs — is split into its own
 * lazily-fetched chunk (Task 19/24, 01-product-spec.md §6's 180 kB budget) rather than shipping
 * that runtime to every product-page visitor, in-stock products included.
 */
const StockAlertDialog = dynamic(() =>
  import('@/components/catalog/stock-alert-dialog').then((m) => m.StockAlertDialog),
);

export interface PurchaseActionsProps {
  productId: string;
  variantId: string;
  quantity: number;
  availability: Availability;
  productSlug: string;
  productName: string;
  variantLabel: string;
  categoryPath: string;
  /** A7: whether the signed-in viewer already has this product wishlisted; always false for guests. */
  inWishlist: boolean;
  /** Store settings are resolved on the server with the configured fallback. */
  supportWhatsapp?: string;
  productUrl?: string;
}

export function PurchaseActions({
  productId,
  variantId,
  quantity,
  availability,
  productSlug,
  productName,
  variantLabel,
  categoryPath,
  inWishlist,
  supportWhatsapp,
  productUrl,
}: PurchaseActionsProps) {
  const t = useTranslations('catalog');
  const message = t('whatsappMessage', { name: productName, variant: variantLabel, url: productUrl ?? '' });
  const whatsappUrl = supportWhatsapp
    ? `https://wa.me/${supportWhatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`
    : null;
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="purchase-actions"
      data-variant-id={variantId}
      data-quantity={quantity}
    >
      <AddToCartButton variantId={variantId} quantity={quantity} availability={availability} size="lg" />
      {availability === 'OUT_OF_STOCK' && (
        <StockAlertDialog variantId={variantId} productName={productName} />
      )}
      <WishlistButton productId={productId} initialInWishlist={inWishlist} />
      <CompareButton productId={productId} categoryPath={categoryPath} />
      {whatsappUrl && (
        <Button asChild variant="whatsapp">
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-4" aria-hidden />
            {t('askOnWhatsApp')}
          </a>
        </Button>
      )}
      <AskAiButton productSlug={productSlug} />
    </div>
  );
}
