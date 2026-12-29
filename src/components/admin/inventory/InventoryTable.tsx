'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { AdjustStockDialog } from './AdjustStockDialog';
import { TransferStockDialog } from './TransferStockDialog';
import { adminSetLowStockThreshold } from '@/features/inventory/admin-actions';
import type { InventoryRowDTO } from '@/features/inventory/admin-queries';

export function InventoryTable({
  items,
  total,
  page,
  warehouses,
}: {
  items: InventoryRowDTO[];
  total: number;
  page: number;
  warehouses: { id: string; code: string; name: string }[];
}) {
  const router = useRouter();
  const [adjust, setAdjust] = useState<InventoryRowDTO | null>(null);
  const [transfer, setTransfer] = useState<InventoryRowDTO | null>(null);
  const [, startTransition] = useTransition();

  const saveThreshold = (row: InventoryRowDTO, value: number) => {
    startTransition(async () => {
      const res = await adminSetLowStockThreshold({ variantId: row.variantId, lowStockThreshold: value });
      if (res.ok) {
        toast.success(`Threshold for ${row.sku} set to ${value}`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const columns: ColumnDef<InventoryRowDTO>[] = [
    {
      id: 'product',
      header: 'Product',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.productName}</div>
          <div className="text-xs text-ink-2 dark:text-on-dark-2">{row.original.variantLabel}</div>
        </div>
      ),
    },
    {
      accessorKey: 'sku',
      header: 'SKU',
      cell: ({ row }) => <code className="font-mono text-xs">{row.original.sku}</code>,
    },
    {
      id: 'warehouse',
      header: 'Warehouse',
      cell: ({ row }) => `${row.original.warehouseCode} — ${row.original.warehouseName}`,
    },
    { accessorKey: 'onHand', header: 'On hand' },
    { accessorKey: 'reserved', header: 'Reserved' },
    {
      id: 'available',
      header: 'Available',
      cell: ({ row }) => (
        <span className={row.original.isLow ? 'font-medium text-warning' : undefined}>
          {row.original.available}
          {row.original.isLow && (
            <Badge className="ml-2" variant="outline">
              Low
            </Badge>
          )}
        </span>
      ),
    },
    {
      id: 'threshold',
      header: 'Threshold',
      cell: ({ row }) => (
        <Input
          className="w-20"
          type="number"
          min={0}
          defaultValue={row.original.threshold}
          aria-label={`Low-stock threshold for ${row.original.sku}`}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (v !== row.original.threshold) saveThreshold(row.original, v);
          }}
        />
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setAdjust(row.original);
            }}
          >
            Adjust
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setTransfer(row.original);
            }}
          >
            Transfer
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminTableToolbar
        searchPlaceholder="SKU or product name"
        filters={[
          {
            key: 'warehouseId',
            label: 'Warehouse',
            options: warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` })),
          },
          { key: 'lowStock', label: 'Stock', options: [{ value: '1', label: 'Low stock only' }] },
        ]}
      />
      <AdminDataTable
        columns={columns}
        data={items}
        total={total}
        page={page}
        emptyMessage="No inventory rows match these filters"
      />
      {adjust && (
        <AdjustStockDialog
          row={adjust}
          onClose={() => {
            setAdjust(null);
          }}
        />
      )}
      {transfer && (
        <TransferStockDialog
          row={transfer}
          warehouses={warehouses}
          onClose={() => {
            setTransfer(null);
          }}
        />
      )}
    </>
  );
}
