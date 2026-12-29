'use client';

import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SAVED_VIEWS, type AdminOrderRowDTO } from '@/features/orders/admin-queries';
import { formatMoney } from '@/lib/money';

const STATUS_TONE: Record<string, 'default' | 'outline' | 'secondary' | 'destructive'> = {
  PENDING_PAYMENT: 'outline',
  CONFIRMED: 'default',
  PROCESSING: 'default',
  SHIPPED: 'secondary',
  OUT_FOR_DELIVERY: 'secondary',
  DELIVERED: 'default',
  CANCELLED: 'destructive',
  REFUNDED: 'destructive',
  PAYMENT_FAILED: 'destructive',
};

export function OrdersTable({
  items,
  total,
  page,
}: {
  items: AdminOrderRowDTO[];
  total: number;
  page: number;
}) {
  const columns: ColumnDef<AdminOrderRowDTO>[] = [
    {
      accessorKey: 'orderNumber',
      header: 'Order',
      cell: ({ row }) => <span className="font-mono">{row.original.orderNumber}</span>,
    },
    {
      accessorKey: 'createdAt',
      header: 'Date',
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }),
    },
    {
      id: 'customer',
      header: 'Customer',
      cell: ({ row }) => (
        <div>
          <div>{row.original.contactName}</div>
          <div className="font-mono text-xs text-ink-2 dark:text-on-dark-2">{row.original.contactPhone}</div>
        </div>
      ),
    },
    { accessorKey: 'country', header: 'Country' },
    { accessorKey: 'itemCount', header: 'Items' },
    {
      id: 'total',
      header: 'Total',
      cell: ({ row }) => (
        <div className="text-right">
          <div className="font-medium">
            {formatMoney({ amount: row.original.totalMinor, currency: row.original.currency }, 'en')}
          </div>
          <div className="text-xs text-ink-2 dark:text-on-dark-2">
            ${(row.original.totalUsdCents / 100).toFixed(2)}
          </div>
        </div>
      ),
    },
    {
      id: 'payment',
      header: 'Payment',
      cell: ({ row }) =>
        row.original.paymentMethod ? (
          <div>
            <div>{row.original.paymentMethod}</div>
            <div className="text-xs text-ink-2 dark:text-on-dark-2">{row.original.paymentStatus}</div>
          </div>
        ) : (
          <span className="text-ink-3 dark:text-on-dark-3">—</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={STATUS_TONE[row.original.status] ?? 'outline'}>{row.original.status}</Badge>
      ),
    },
    { accessorKey: 'fulfilmentType', header: 'Fulfilment' },
  ];

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {SAVED_VIEWS.map((v) => (
          <Button key={v.key} size="sm" variant="outline" asChild>
            <Link href={`/admin/orders?${new URLSearchParams(v.query).toString()}`}>{v.label}</Link>
          </Button>
        ))}
        <Button size="sm" variant="ghost" asChild>
          <Link href="/admin/orders">All orders</Link>
        </Button>
      </div>
      <AdminTableToolbar
        searchPlaceholder="Order number, name or phone"
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: Object.keys(STATUS_TONE).map((s) => ({ value: s, label: s })),
          },
          {
            key: 'country',
            label: 'Country',
            options: ['SO', 'KE', 'ET', 'DJ', 'UG'].map((c) => ({ value: c, label: c })),
          },
          {
            key: 'method',
            label: 'Payment',
            options: ['EVC_PLUS', 'EDAHAB', 'MPESA', 'TELEBIRR', 'CARD', 'COD'].map((m) => ({
              value: m,
              label: m,
            })),
          },
        ]}
      />
      <AdminDataTable
        columns={columns}
        data={items}
        total={total}
        page={page}
        rowHref={(row) => `/admin/orders/${row.id}`}
        emptyMessage="No orders match these filters"
      />
    </>
  );
}
