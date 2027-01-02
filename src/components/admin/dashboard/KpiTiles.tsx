import type { DashboardDTO } from '@/features/admin/dashboard-queries';

const usd = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function KpiTiles({ kpis }: { kpis: DashboardDTO['kpis'] }) {
  const tiles = [
    { label: 'Revenue today', value: usd(kpis.revenueTodayUsdCents) },
    { label: 'Revenue 7 days', value: usd(kpis.revenue7dUsdCents) },
    { label: 'Revenue 30 days', value: usd(kpis.revenue30dUsdCents) },
    { label: 'Orders today', value: String(kpis.ordersToday) },
    { label: 'Average order value 30d', value: usd(kpis.aov30dUsdCents) },
    { label: 'Pending payments', value: String(kpis.pendingPayments) },
    { label: 'Awaiting fulfilment', value: String(kpis.awaitingFulfilment) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      {tiles.map((t) => (
        <div
          key={t.label}
          className="rounded-lg border border-hairline bg-card p-3 dark:border-hairline-dark"
        >
          <dt className="text-xs text-ink-2 dark:text-on-dark-2">{t.label}</dt>
          <dd className="font-display text-xl">{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}
