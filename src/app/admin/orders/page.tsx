import type { CountryCode, OrderStatus, PaymentMethod } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminOrders } from '@/features/orders/admin-queries';
import { OrdersTable } from '@/components/admin/orders/OrdersTable';

export const dynamic = 'force-dynamic';

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await getAdminSession();
  const p = parseTableParams(await searchParams, {
    sortKeys: [],
    filterKeys: ['status', 'country', 'method', 'dateFrom', 'dateTo'] as const,
  });
  const { items, total } = await listAdminOrders({
    status: p.filters.status as OrderStatus | undefined,
    country: p.filters.country as CountryCode | undefined,
    method: p.filters.method as PaymentMethod | undefined,
    dateFrom: p.filters.dateFrom,
    dateTo: p.filters.dateTo,
    q: p.q ?? undefined,
    page: p.page,
  });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">
        Orders <span className="text-base text-ink-2 dark:text-on-dark-2">({total})</span>
      </h1>
      <OrdersTable items={items} total={total} page={p.page} />
    </div>
  );
}
