'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export interface ProductPromotionRow {
  id: string;
  name: string;
  variantId: string | null;
  promotionPriceUsdCents: number;
  startsAt: string;
  endsAt: string;
  status: string;
  badgeText: string | null;
}

export function ProductPromotionsTab({
  productId,
  variants,
  promotions,
}: {
  productId: string;
  variants: { id: string; label: string }[];
  promotions: ProductPromotionRow[];
}) {
  const labelFor = (variantId: string | null): string =>
    variantId ? (variants.find((v) => v.id === variantId)?.label ?? variantId) : 'All variants';
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button asChild>
          <Link href={`/admin/promotions/new?productId=${productId}`}>New promotion</Link>
        </Button>
      </div>
      {promotions.length === 0 ? (
        <p className="text-sm text-ink-2 dark:text-on-dark-2">No promotions for this product yet.</p>
      ) : (
        <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
          {promotions.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
              <Link href={`/admin/promotions/${p.id}`} className="font-medium underline">
                {p.name}
              </Link>
              <span className="text-ink-2 dark:text-on-dark-2">{labelFor(p.variantId)}</span>
              <span className="font-mono">${(p.promotionPriceUsdCents / 100).toFixed(2)}</span>
              <span className="text-ink-2 dark:text-on-dark-2">
                {new Date(p.startsAt).toLocaleDateString('en-KE')} →{' '}
                {new Date(p.endsAt).toLocaleDateString('en-KE')}
              </span>
              <Badge className="ml-auto" variant="outline">
                {p.status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
