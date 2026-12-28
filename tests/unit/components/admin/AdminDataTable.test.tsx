import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
const replace = vi.fn();
const search = new URLSearchParams('page=1');
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/admin/things',
  useSearchParams: () => search,
}));
import { AdminDataTable } from '@/components/admin/data-table/AdminDataTable';
import type { ColumnDef } from '@tanstack/react-table';

afterEach(() => {
  cleanup();
  replace.mockClear();
});

interface Row {
  id: string;
  name: string;
  qty: number;
}
const columns: ColumnDef<Row>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'qty', header: 'Qty' },
];
const data: Row[] = [
  { id: '1', name: 'Alpha', qty: 2 },
  { id: '2', name: 'Beta', qty: 5 },
];

describe('AdminDataTable', () => {
  it('renders rows, pagination summary and navigates pages via URL', () => {
    render(<AdminDataTable columns={columns} data={data} total={120} page={1} sortableKeys={['qty']} />);
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('1–50 of 120')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(replace).toHaveBeenCalledWith('/admin/things?page=2', { scroll: false });
  });
  it('toggles sort in the URL for sortable columns', () => {
    render(<AdminDataTable columns={columns} data={data} total={2} page={1} sortableKeys={['qty']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Qty' }));
    expect(replace).toHaveBeenLastCalledWith('/admin/things?sort=qty%3Aasc', { scroll: false });
  });
  it('shows empty message and bulk actions on selection', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <AdminDataTable columns={columns} data={[]} total={0} page={1} emptyMessage="Nothing here" />,
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    rerender(
      <AdminDataTable
        columns={columns}
        data={data}
        total={2}
        page={1}
        bulk={[{ label: 'Archive', onSelect }]}
      />,
    );
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(onSelect).toHaveBeenCalledWith([data[0]]);
  });
});
