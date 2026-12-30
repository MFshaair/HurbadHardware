import type { CountryCode } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminCustomers } from '@/features/users/admin-queries';
import { CustomersTable } from '@/components/admin/customers/CustomersTable';

export const dynamic = 'force-dynamic';

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await getAdminSession();
  const p = parseTableParams(await searchParams, {
    sortKeys: [],
    filterKeys: ['country', 'blocked'] as const,
  });
  const { items, total } = await listAdminCustomers({
    q: p.q ?? undefined,
    country: p.filters.country as CountryCode | undefined,
    blocked: p.filters.blocked as '1' | '0' | undefined,
    page: p.page,
  });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">
        Customers <span className="text-base text-ink-2 dark:text-on-dark-2">({total})</span>
      </h1>
      <CustomersTable items={items} total={total} page={p.page} />
    </div>
  );
}
