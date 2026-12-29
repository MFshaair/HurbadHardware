'use client';

import { useTransition } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Button } from '@/components/ui/button';
import { useTableParams } from '@/components/admin/data-table/useTableParams';
import { adminExportMovementsCsv } from '@/features/inventory/admin-actions';
import type { MovementRowDTO } from '@/features/inventory/admin-queries';

const TYPES = ['RECEIVE', 'SALE', 'RETURN', 'ADJUSTMENT', 'TRANSFER_OUT', 'TRANSFER_IN', 'DAMAGE'] as const;

export function MovementsTable({
  items,
  total,
  page,
  warehouses,
  canExport,
}: {
  items: MovementRowDTO[];
  total: number;
  page: number;
  warehouses: { id: string; code: string; name: string }[];
  canExport: boolean;
}) {
  const { params } = useTableParams();
  const [pending, startTransition] = useTransition();

  const columns: ColumnDef<MovementRowDTO>[] = [
    {
      accessorKey: 'createdAt',
      header: 'When',
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }),
    },
    {
      accessorKey: 'sku',
      header: 'SKU',
      cell: ({ row }) => <code className="font-mono text-xs">{row.original.sku}</code>,
    },
    { accessorKey: 'productName', header: 'Product' },
    { accessorKey: 'warehouseCode', header: 'Warehouse' },
    { accessorKey: 'type', header: 'Type' },
    {
      accessorKey: 'quantity',
      header: 'Qty',
      cell: ({ row }) => (
        <span className={row.original.quantity < 0 ? 'text-danger' : 'text-success'}>
          {row.original.quantity > 0 ? `+${row.original.quantity}` : row.original.quantity}
        </span>
      ),
    },
    { accessorKey: 'reference', header: 'Reference', cell: ({ row }) => row.original.reference ?? '—' },
    { accessorKey: 'actor', header: 'Actor' },
  ];

  const exportCsv = () => {
    startTransition(async () => {
      const res = await adminExportMovementsCsv({
        warehouseId: params.get('warehouseId') ?? undefined,
        type: (params.get('type') as MovementRowDTO['type'] | null) ?? undefined,
        page: 1,
      });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      window.open(res.data.url, '_blank', 'noopener');
    });
  };

  return (
    <>
      <AdminTableToolbar
        searchPlaceholder=""
        filters={[
          {
            key: 'warehouseId',
            label: 'Warehouse',
            options: warehouses.map((w) => ({ value: w.id, label: w.code })),
          },
          { key: 'type', label: 'Type', options: TYPES.map((t) => ({ value: t, label: t })) },
        ]}
      >
        {canExport && (
          <Button
            variant="outline"
            onClick={() => {
              exportCsv();
            }}
            disabled={pending}
          >
            {pending ? 'Preparing…' : 'Export CSV'}
          </Button>
        )}
      </AdminTableToolbar>
      <AdminDataTable
        columns={columns}
        data={items}
        total={total}
        page={page}
        emptyMessage="No movements recorded"
      />
    </>
  );
}
