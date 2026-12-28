'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { PAGE_SIZE } from '@/features/admin/table-params';
import { useTableParams } from './useTableParams';

export interface AdminDataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  total: number;
  page: number;
  pageSize?: number;
  sortableKeys?: string[];
  rowHref?: (row: T) => string;
  emptyMessage?: string;
  bulk?: { label: string; onSelect: (rows: T[]) => void }[];
  getRowId?: (row: T) => string;
}

export function AdminDataTable<T>({
  columns,
  data,
  total,
  page,
  pageSize = PAGE_SIZE,
  sortableKeys = [],
  rowHref,
  emptyMessage = 'No results',
  bulk,
  getRowId,
}: AdminDataTableProps<T>) {
  const { params, set } = useTableParams();
  const router = useRouter();
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const currentSort = params.get('sort');

  const allColumns = useMemo<ColumnDef<T>[]>(() => {
    if (!bulk?.length) return columns;
    const sel: ColumnDef<T> = {
      id: '__select',
      enableSorting: false,
      header: ({ table }) => (
        <Checkbox
          aria-label="Select all"
          checked={table.getIsAllPageRowsSelected()}
          onCheckedChange={(v) => {
            table.toggleAllPageRowsSelected(!!v);
          }}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          aria-label="Select row"
          checked={row.getIsSelected()}
          onCheckedChange={(v) => {
            row.toggleSelected(!!v);
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
        />
      ),
    };
    return [sel, ...columns];
  }, [columns, bulk]);

  const table = useReactTable({
    data,
    columns: allColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
    enableRowSelection: !!bulk?.length,
    getRowId: getRowId ? (r) => getRowId(r) : undefined,
  });

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);

  const toggleSort = (key: string) => {
    const [k, d] = (currentSort ?? '').split(':');
    const next = k === key ? (d === 'asc' ? 'desc' : d === 'desc' ? null : 'asc') : 'asc';
    set({ sort: next ? `${key}:${next}` : null }, { resetPage: true });
  };

  return (
    <div className="space-y-3">
      {bulk?.length && selected.length > 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-hairline bg-soft px-3 py-2 text-sm dark:border-hairline-dark dark:bg-night-3">
          <span>{selected.length} selected</span>
          {bulk.map((b) => (
            <Button
              key={b.label}
              size="sm"
              variant="outline"
              onClick={() => {
                b.onSelect(selected);
                setRowSelection({});
              }}
            >
              {b.label}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-hairline bg-card dark:border-hairline-dark">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => {
                  const key = h.column.id;
                  const sortable = sortableKeys.includes(key);
                  const [sk, sd] = (currentSort ?? '').split(':');
                  const label = flexRender(h.column.columnDef.header, h.getContext());
                  return (
                    <TableHead key={h.id}>
                      {sortable ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          aria-label={`Sort by ${typeof h.column.columnDef.header === 'string' ? h.column.columnDef.header : key}`}
                          onClick={() => {
                            toggleSort(key);
                          }}
                        >
                          {label}
                          {sk === key ? (
                            sd === 'asc' ? (
                              <ArrowUp size={14} />
                            ) : (
                              <ArrowDown size={14} />
                            )
                          ) : (
                            <ArrowUpDown size={14} className="text-ink-3 dark:text-on-dark-3" />
                          )}
                        </button>
                      ) : (
                        label
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={allColumns.length}
                  className="py-10 text-center text-ink-2 dark:text-on-dark-2"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? 'selected' : undefined}
                  className={rowHref ? 'cursor-pointer hover:bg-soft dark:hover:bg-night-3' : undefined}
                  onClick={
                    rowHref
                      ? () => {
                          router.push(rowHref(row.original));
                        }
                      : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-sm text-ink-2 dark:text-on-dark-2">
        <span>
          {from}–{to} of {total}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => {
              set({ page: String(page - 1) });
            }}
          >
            <ChevronLeft size={16} />
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => {
              set({ page: String(page + 1) });
            }}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </div>
    </div>
  );
}
