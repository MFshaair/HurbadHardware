import Link from 'next/link';
import type { PromotionStatus } from '@prisma/client';
import { requireRole } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminPromotions } from '@/features/pricing/promotions-admin';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export default async function AdminPromotionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole('MANAGER');
  const p = parseTableParams(await searchParams, { sortKeys: [], filterKeys: ['status'] as const });
  const { items, total } = await listAdminPromotions({
    q: p.q ?? undefined,
    status: p.filters.status as PromotionStatus | undefined,
    page: p.page,
  });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">
          Promotions <span className="text-base text-ink-2 dark:text-on-dark-2">({total})</span>
        </h1>
        <Button asChild>
          <Link href="/admin/promotions/new">New promotion</Link>
        </Button>
      </div>
      <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
        {items.map((r) => (
          <li key={r.id}>
            <Link
              href={`/admin/promotions/${r.id}`}
              className="flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-soft dark:hover:bg-night-3"
            >
              <span className="font-medium">{r.name}</span>
              <span className="text-ink-2 dark:text-on-dark-2">{r.target}</span>
              <span className="font-mono">${(r.promotionPriceUsdCents / 100).toFixed(2)}</span>
              {r.badgeText && <Badge variant="secondary">{r.badgeText}</Badge>}
              <Badge variant={r.effectiveStatus === 'ACTIVE' ? 'default' : 'outline'}>
                {r.effectiveStatus}
              </Badge>
              <span className="ml-auto text-xs text-ink-2 dark:text-on-dark-2">
                {new Date(r.startsAt).toLocaleString('en-KE')} → {new Date(r.endsAt).toLocaleString('en-KE')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
