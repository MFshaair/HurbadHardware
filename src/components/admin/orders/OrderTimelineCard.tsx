import { Badge } from '@/components/ui/badge';
import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

export function OrderTimelineCard({ order }: { order: AdminOrderDetailDTO }) {
  return (
    <section className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Timeline</h2>
      <ol className="space-y-2 border-l border-hairline pl-3 text-sm dark:border-hairline-dark">
        {order.statusHistory.map((h) => (
          <li key={h.id}>
            <span className="font-medium">
              {h.from ?? '—'} → {h.to}
            </span>
            <span className="ml-2 text-xs text-ink-2 dark:text-on-dark-2">
              {new Date(h.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })} · {h.actor}
            </span>
            {h.note && <p className="text-xs text-ink-2 dark:text-on-dark-2">{h.note}</p>}
          </li>
        ))}
      </ol>
      <h3 className="text-sm font-medium">Notifications sent</h3>
      <ul className="space-y-1 text-xs text-ink-2 dark:text-on-dark-2">
        {order.notifications.length === 0 ? (
          <li>None yet</li>
        ) : (
          order.notifications.map((n) => (
            <li key={n.id} className="flex items-center gap-2">
              <span>{n.templateKey}</span>
              <span>{n.channel}</span>
              <span className="font-mono">{n.recipient}</span>
              <Badge
                variant={
                  n.status === 'DELIVERED' || n.status === 'SENT'
                    ? 'default'
                    : n.status === 'FAILED'
                      ? 'destructive'
                      : 'outline'
                }
              >
                {n.status}
              </Badge>
              <span className="ml-auto">
                {new Date(n.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
              </span>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
