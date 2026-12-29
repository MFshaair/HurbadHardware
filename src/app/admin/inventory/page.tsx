import Link from 'next/link';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listInventory, listWarehouseOptions } from '@/features/inventory/admin-queries';
import { InventoryTable } from '@/components/admin/inventory/InventoryTable';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await getAdminSession();
  const p = parseTableParams(await searchParams, {
    sortKeys: [],
    filterKeys: ['warehouseId', 'lowStock'] as const,
  });
  const [{ items, total }, warehouses] = await Promise.all([
    listInventory({
      q: p.q ?? undefined,
      warehouseId: p.filters.warehouseId,
      lowStock: p.filters.lowStock === '1',
      page: p.page,
    }),
    listWarehouseOptions(),
  ]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">Inventory</h1>
        <Button asChild variant="outline">
          <Link href="/admin/inventory/movements">Movement ledger</Link>
        </Button>
      </div>
      <InventoryTable items={items} total={total} page={p.page} warehouses={warehouses} />
    </div>
  );
}
