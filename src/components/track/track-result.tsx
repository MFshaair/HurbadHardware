'use client';

import { useTranslations } from 'next-intl';
import type { OrderTrackingDTO } from '@/features/orders';
import { OrderTimeline } from '@/components/orders/order-timeline';
import { Badge } from '@/components/ui/badge';

export function TrackResult({ tracking }: { tracking: OrderTrackingDTO }) {
  const t = useTranslations('track');
  const tOrder = useTranslations('order');
  return (
    <section
      aria-labelledby="track-result"
      className="rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark"
    >
      <h2 id="track-result" className="font-display text-xl font-bold">
        {t('resultTitle')}
      </h2>
      <p className="mt-1 font-mono text-sm text-ink-2 dark:text-on-dark-2">{tracking.orderNumber}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge>{tOrder(`status.${tracking.status}`)}</Badge>
        <span className="text-sm text-ink-2 dark:text-on-dark-2">
          {t('maskedPhone', { phone: tracking.maskedPhone })}
        </span>
        <span className="text-sm text-ink-2 dark:text-on-dark-2">
          {t('itemCount', { count: tracking.itemCount })}
        </span>
      </div>
      <div className="mt-6">
        <OrderTimeline
          timeline={tracking.timeline}
          shipments={tracking.shipments}
          current={tracking.status}
        />
      </div>
    </section>
  );
}
