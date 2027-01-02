import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import type { DashboardDTO } from '@/features/admin/dashboard-queries';

export function DashboardLists({ data }: { data: DashboardDTO }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="mb-2 font-display text-lg">Low stock</h2>
        <ul className="space-y-1 text-sm">
          {data.lowStock.length === 0 ? (
            <li className="text-ink-2 dark:text-on-dark-2">Everything is above its threshold.</li>
          ) : (
            data.lowStock.map((l) => (
              <li key={`${l.variantId}-${l.warehouseCode}`} className="flex items-center gap-2">
                <Link href={`/admin/products/${l.productId}`} className="underline">
                  {l.productName}
                </Link>
                <code className="text-xs">{l.sku}</code>
                <span className="text-ink-2 dark:text-on-dark-2">{l.warehouseCode}</span>
                <span className="ml-auto text-warning">
                  {l.available} / {l.threshold}
                </span>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="mb-2 font-display text-lg">Recent orders</h2>
        <ul className="space-y-1 text-sm">
          {data.recentOrders.map((o) => (
            <li key={o.id} className="flex items-center gap-2">
              <Link href={`/admin/orders/${o.id}`} className="font-mono underline">
                {o.orderNumber}
              </Link>
              <span className="text-ink-2 dark:text-on-dark-2">{o.contactName}</span>
              <Badge variant="outline">{o.status}</Badge>
              <span className="ml-auto font-mono">${(o.totalUsdCents / 100).toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="mb-2 font-display text-lg">Reviews awaiting moderation</h2>
        <ul className="space-y-1 text-sm">
          {data.pendingReviews.length === 0 ? (
            <li className="text-ink-2 dark:text-on-dark-2">Queue is clear.</li>
          ) : (
            data.pendingReviews.map((r) => (
              <li key={r.id}>
                <Link href="/admin/reviews" className="underline">
                  {r.productName}
                </Link>{' '}
                · {r.rating}★ · <span className="text-ink-2 dark:text-on-dark-2">{r.body.slice(0, 60)}…</span>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="mb-2 font-display text-lg">Unanswered questions</h2>
        <ul className="space-y-1 text-sm">
          {data.unansweredQuestions.length === 0 ? (
            <li className="text-ink-2 dark:text-on-dark-2">Queue is clear.</li>
          ) : (
            data.unansweredQuestions.map((q) => (
              <li key={q.id}>
                <Link href="/admin/questions" className="underline">
                  {q.productName}
                </Link>{' '}
                · <span className="text-ink-2 dark:text-on-dark-2">{q.body.slice(0, 70)}…</span>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
