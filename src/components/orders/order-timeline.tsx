'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { OrderStatus } from '@prisma/client';
import type { OrderShipmentDTO, OrderTimelineEntryDTO } from '@/features/orders';
import { cn } from '@/lib/utils';

interface Entry {
  key: string;
  label: string;
  at: string;
  detail: string | null;
  href?: string;
  hrefLabel?: string;
  isStatus: boolean;
  status?: OrderStatus;
}

const SHIPMENT_STATUSES = [
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED_ATTEMPT',
] as const;

export function OrderTimeline({
  timeline,
  shipments,
  current,
}: {
  timeline: OrderTimelineEntryDTO[];
  shipments: OrderShipmentDTO[];
  current: OrderStatus;
}) {
  const t = useTranslations('order');
  const format = useFormatter();

  const shipmentStatusLabel = (status: string): string =>
    (SHIPMENT_STATUSES as readonly string[]).includes(status)
      ? t(`shipmentStatus.${status as (typeof SHIPMENT_STATUSES)[number]}`)
      : status;

  const entries: Entry[] = [
    ...timeline.map((e, i): Entry => ({
      key: `s${i}`,
      label: t(`status.${e.status}`),
      at: e.at,
      detail: e.note,
      isStatus: true,
      status: e.status,
    })),
    ...shipments.flatMap((s, si) =>
      s.events.map((ev, ei): Entry => ({
        key: `e${si}-${ei}`,
        label: shipmentStatusLabel(ev.status),
        at: ev.at,
        detail: [ev.description, ev.location].filter(Boolean).join(' · ') || null,
        href: s.trackingUrl ?? undefined,
        hrefLabel: s.trackingNumber ?? undefined,
        isStatus: false,
      })),
    ),
  ].sort((a, b) => a.at.localeCompare(b.at));

  if (entries.length === 0) {
    return <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('timeline.empty')}</p>;
  }

  return (
    <ol className="relative ms-2 border-s border-hairline ps-6 dark:border-hairline-dark">
      {entries.map((e) => {
        const isCurrent = e.isStatus && e.status === current;
        return (
          <li key={e.key} aria-current={isCurrent ? 'step' : undefined} className="relative pb-6 last:pb-0">
            <span
              aria-hidden="true"
              className={cn(
                'absolute -start-[29px] top-1 h-3 w-3 rounded-full ring-4 ring-card',
                isCurrent ? 'bg-primary' : 'bg-hairline dark:bg-hairline-dark',
              )}
            />
            <p
              className={cn(
                'text-sm',
                isCurrent ? 'font-semibold text-ink dark:text-on-dark' : 'text-ink dark:text-on-dark',
              )}
            >
              {e.label}
            </p>
            <time dateTime={e.at} className="block text-xs text-ink-3 dark:text-on-dark-3">
              {format.dateTime(new Date(e.at), {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'Africa/Nairobi',
              })}
            </time>
            {e.detail ? <p className="mt-1 text-sm text-ink-2 dark:text-on-dark-2">{e.detail}</p> : null}
            {e.href && e.hrefLabel ? (
              <a
                href={e.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-sm font-medium text-primary underline"
              >
                {e.hrefLabel}
              </a>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
