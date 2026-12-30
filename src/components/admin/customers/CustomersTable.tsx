'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Badge } from '@/components/ui/badge';
import type { AdminCustomerRowDTO } from '@/features/users/admin-queries';

export function CustomersTable({
  items,
  total,
  page,
}: {
  items: AdminCustomerRowDTO[];
  total: number;
  page: number;
}) {
  const columns: ColumnDef<AdminCustomerRowDTO>[] = [
    { accessorKey: 'name', header: 'Name', cell: ({ row }) => row.original.name ?? '—' },
    {
      accessorKey: 'phone',
      header: 'Phone',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.phone ?? '—'}</span>,
    },
    { accessorKey: 'email', header: 'Email', cell: ({ row }) => row.original.email ?? '—' },
    { accessorKey: 'country', header: 'Country' },
    { accessorKey: 'orderCount', header: 'Orders' },
    {
      id: 'spend',
      header: 'Spend',
      cell: ({ row }) => <span className="font-mono">${(row.original.spendUsdCents / 100).toFixed(2)}</span>,
    },
    {
      accessorKey: 'createdAt',
      header: 'Joined',
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString('en-KE'),
    },
    {
      id: 'blocked',
      header: '',
      cell: ({ row }) => (row.original.isBlocked ? <Badge variant="destructive">Blocked</Badge> : null),
    },
  ];
  return (
    <>
      <AdminTableToolbar
        searchPlaceholder="Name, phone or email"
        filters={[
          {
            key: 'country',
            label: 'Country',
            options: ['SO', 'KE', 'ET', 'DJ', 'UG'].map((c) => ({ value: c, label: c })),
          },
          {
            key: 'blocked',
            label: 'Status',
            options: [
              { value: '1', label: 'Blocked' },
              { value: '0', label: 'Active' },
            ],
          },
        ]}
      />
      <AdminDataTable
        columns={columns}
        data={items}
        total={total}
        page={page}
        rowHref={(r) => `/admin/customers/${r.id}`}
        emptyMessage="No customers match these filters"
      />
    </>
  );
}
