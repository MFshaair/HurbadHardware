'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Badge } from '@/components/ui/badge';
import { adminBulkSetProductStatus } from '@/features/catalog/admin-actions';
import type { AdminProductRowDTO } from '@/features/catalog/admin-queries';

const STATUS_VARIANT: Record<string, 'default' | 'outline' | 'secondary'> = {
  ACTIVE: 'default',
  DRAFT: 'outline',
  ARCHIVED: 'secondary',
};
const usd = (cents: number | null): string => (cents === null ? '—' : `$${(cents / 100).toFixed(2)}`);

export function ProductsTable({
  items,
  total,
  page,
  canWrite,
  categories,
  brands,
}: {
  items: AdminProductRowDTO[];
  total: number;
  page: number;
  canWrite: boolean;
  categories: { value: string; label: string }[];
  brands: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const columns: ColumnDef<AdminProductRowDTO>[] = [
    {
      id: 'image',
      header: '',
      cell: ({ row }) =>
        row.original.imageUrl ? (
          <Image
            src={row.original.imageUrl}
            alt=""
            width={40}
            height={40}
            className="rounded-md bg-soft object-contain dark:bg-night-3"
          />
        ) : (
          <div className="h-10 w-10 rounded-md bg-soft dark:bg-night-3" aria-hidden />
        ),
    },
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.name}</div>
          <div className="font-mono text-xs text-ink-2 dark:text-on-dark-2">{row.original.sku}</div>
        </div>
      ),
    },
    { accessorKey: 'brand', header: 'Brand', cell: ({ row }) => row.original.brand ?? '—' },
    {
      accessorKey: 'categoryPath',
      header: 'Category',
      cell: ({ row }) => (
        <span className="text-xs text-ink-2 dark:text-on-dark-2">{row.original.categoryPath}</span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={STATUS_VARIANT[row.original.status] ?? 'outline'}>{row.original.status}</Badge>
      ),
    },
    {
      id: 'price',
      header: 'Price',
      cell: ({ row }) => <span className="font-mono">{usd(row.original.priceUsdCents)}</span>,
    },
    { accessorKey: 'stock', header: 'Stock' },
    {
      id: 'rating',
      header: 'Rating',
      cell: ({ row }) =>
        row.original.ratingCount === 0
          ? '—'
          : `${row.original.ratingAvg.toFixed(1)} (${row.original.ratingCount})`,
    },
    {
      accessorKey: 'updatedAt',
      header: 'Updated',
      cell: ({ row }) => new Date(row.original.updatedAt).toLocaleDateString('en-KE'),
    },
  ];

  const bulkStatus = (status: 'ACTIVE' | 'DRAFT' | 'ARCHIVED') => (rows: AdminProductRowDTO[]) => {
    if (!window.confirm(`Set ${rows.length} product(s) to ${status}?`)) return;
    startTransition(async () => {
      const res = await adminBulkSetProductStatus({ productIds: rows.map((r) => r.id), status });
      if (res.ok) {
        toast.success(`${res.data.updated} product(s) set to ${status}`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <>
      <AdminTableToolbar
        searchPlaceholder="Name or SKU"
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: [
              { value: 'DRAFT', label: 'Draft' },
              { value: 'ACTIVE', label: 'Active' },
              { value: 'ARCHIVED', label: 'Archived' },
            ],
          },
          { key: 'categoryId', label: 'Category', options: categories },
          { key: 'brandId', label: 'Brand', options: brands },
          { key: 'lowStock', label: 'Stock', options: [{ value: '1', label: 'Low stock only' }] },
        ]}
      />
      <AdminDataTable
        columns={columns}
        data={items}
        total={total}
        page={page}
        sortableKeys={['name', 'price', 'updatedAt', 'rating']}
        rowHref={(row) => `/admin/products/${row.id}`}
        getRowId={(row) => row.id}
        emptyMessage="No products match these filters"
        {...(canWrite
          ? {
              bulk: [
                { label: 'Set Active', onSelect: bulkStatus('ACTIVE') },
                { label: 'Set Draft', onSelect: bulkStatus('DRAFT') },
                { label: 'Archive', onSelect: bulkStatus('ARCHIVED') },
              ],
            }
          : {})}
      />
    </>
  );
}
