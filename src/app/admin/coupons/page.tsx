import Link from 'next/link';
import { requireRole } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminCoupons } from '@/features/coupons/admin-queries';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export default async function AdminCouponsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole('MANAGER');
  const p = parseTableParams(await searchParams, { sortKeys: [], filterKeys: ['active'] as const });
  const { items, total } = await listAdminCoupons({
    q: p.q ?? undefined,
    active: p.filters.active as '1' | '0' | undefined,
    page: p.page,
  });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">
          Coupons <span className="text-base text-ink-2 dark:text-on-dark-2">({total})</span>
        </h1>
        <Button asChild>
          <Link href="/admin/coupons/new">New coupon</Link>
        </Button>
      </div>
      <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
        {items.map((c) => (
          <li key={c.id}>
            <Link
              href={`/admin/coupons/${c.id}`}
              className="flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-soft dark:hover:bg-night-3"
            >
              <code className="font-mono font-medium">{c.code}</code>
              <Badge variant="outline">{c.type}</Badge>
              <span>{c.value}</span>
              <span className="text-ink-2 dark:text-on-dark-2">
                min ${(c.minSubtotalUsdCents / 100).toFixed(2)} · {c.scope}
              </span>
              <span className="text-ink-2 dark:text-on-dark-2">
                {c.redemptionCount}
                {c.globalLimit ? ` / ${c.globalLimit}` : ''} used
              </span>
              {!c.isActive && <Badge variant="secondary">Inactive</Badge>}
              <span className="ml-auto text-xs text-ink-2 dark:text-on-dark-2">
                {c.startsAt ? new Date(c.startsAt).toLocaleDateString('en-KE') : '—'} →{' '}
                {c.endsAt ? new Date(c.endsAt).toLocaleDateString('en-KE') : '—'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
