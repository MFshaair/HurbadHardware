'use client';

import Image from 'next/image';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';
import type { OrderSummaryDTO } from '@/features/orders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/layout/empty-state';
import { formatMoney, type Locale } from '@/lib/money';

export function OrderList({ orders }: { orders: OrderSummaryDTO[] }) {
  const t = useTranslations('account.orders');
  const tOrder = useTranslations('order');
  const format = useFormatter();
  const locale = useLocale() as Locale;

  if (orders.length === 0) {
    return (
      <EmptyState
        title={t('emptyTitle')}
        description={t('emptyBody')}
        action={
          <Button asChild>
            <Link href="/">{t('emptyCta')}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
      {orders.map((o) => (
        <li key={o.orderNumber}>
          <Link
            href={`/account/orders/${o.orderNumber}`}
            className="flex items-center gap-4 p-4 transition-colors hover:bg-soft dark:hover:bg-night-3"
          >
            <div className="relative h-14 w-14 flex-none overflow-hidden rounded-md bg-soft dark:bg-night-3">
              {o.firstItemImageUrl ? (
                <Image src={o.firstItemImageUrl} alt="" fill sizes="56px" className="object-cover" />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm font-medium">{o.orderNumber}</p>
              <p className="truncate text-sm text-ink-2 dark:text-on-dark-2">{o.firstItemName}</p>
              <p className="text-xs text-ink-3 dark:text-on-dark-3">
                {[
                  format.dateTime(new Date(o.createdAt), {
                    dateStyle: 'medium',
                    timeZone: 'Africa/Nairobi',
                  }),
                  t('itemCount', { count: o.itemCount }),
                ].join(' · ')}
              </p>
            </div>
            <div className="flex flex-none flex-col items-end gap-1">
              <Badge>{tOrder(`status.${o.status}`)}</Badge>
              <span className="font-display font-semibold">{formatMoney(o.total, locale)}</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
