'use client';

import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import { AdminTableToolbar } from '@/components/admin/data-table/AdminTableToolbar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { JsonDiff } from './JsonDiff';
import type { AuditRowDTO } from '@/features/admin/audit-queries';

const ENTITY_TYPES = [
  'Product',
  'Category',
  'Brand',
  'Attribute',
  'AttributeSet',
  'InventoryLevel',
  'Order',
  'Shipment',
  'OrderItem',
  'Payment',
  'Refund',
  'User',
  'Coupon',
  'Promotion',
  'Review',
  'Question',
  'Banner',
  'Collection',
  'ContentPage',
  'ExchangeRate',
  'DeliveryZone',
  'Warehouse',
  'PaymentMethodConfig',
  'Setting',
  'Report',
];

export function AuditTable({ items, total, page }: { items: AuditRowDTO[]; total: number; page: number }) {
  const [open, setOpen] = useState<AuditRowDTO | null>(null);
  const columns: ColumnDef<AuditRowDTO>[] = [
    {
      accessorKey: 'createdAt',
      header: 'When',
      cell: ({ row }) =>
        new Date(row.original.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }),
    },
    {
      id: 'actor',
      header: 'Actor',
      cell: ({ row }) => row.original.actor?.name ?? row.original.actor?.email ?? 'system',
    },
    { accessorKey: 'action', header: 'Action' },
    { accessorKey: 'entityType', header: 'Entity' },
    {
      accessorKey: 'entityId',
      header: 'Id',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.entityId}</span>,
    },
    {
      id: 'diff',
      header: '',
      cell: ({ row }) => (
        <Button
          size="sm"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(row.original);
          }}
        >
          View diff
        </Button>
      ),
    },
  ];
  return (
    <>
      <AdminTableToolbar
        searchPlaceholder="Entity id"
        filters={[
          { key: 'entityType', label: 'Entity', options: ENTITY_TYPES.map((t) => ({ value: t, label: t })) },
          {
            key: 'action',
            label: 'Action',
            options: ['CREATE', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'EXPORT', 'LOGIN'].map((a) => ({
              value: a,
              label: a,
            })),
          },
        ]}
      />
      <AdminDataTable columns={columns} data={items} total={total} page={page} />
      <Dialog
        open={!!open}
        onOpenChange={(o) => {
          if (!o) setOpen(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {open?.entityType} {open?.entityId} — {open?.action}
            </DialogTitle>
          </DialogHeader>
          {open && <JsonDiff before={open.before} after={open.after} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
