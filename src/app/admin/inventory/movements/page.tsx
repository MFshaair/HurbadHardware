import type { StockMovementType } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listMovements, listWarehouseOptions } from '@/features/inventory/admin-queries';
import { MovementsTable } from '@/components/admin/inventory/MovementsTable';

export const dynamic = 'force-dynamic';

export default async function AdminMovementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  const p = parseTableParams(await searchParams, {
    sortKeys: [],
    filterKeys: ['warehouseId', 'type', 'variantId'] as const,
  });
  const [{ items, total }, warehouses] = await Promise.all([
    listMovements({
      warehouseId: p.filters.warehouseId,
      type: p.filters.type as StockMovementType | undefined,
      variantId: p.filters.variantId,
      page: p.page,
    }),
    listWarehouseOptions(),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Stock movements</h1>
      <MovementsTable
        items={items}
        total={total}
        page={p.page}
        warehouses={warehouses}
        canExport={session.user.role !== 'STAFF'}
      />
    </div>
  );
}
