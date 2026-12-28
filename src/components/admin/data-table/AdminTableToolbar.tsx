'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useTableParams } from './useTableParams';

export interface FilterDef {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

export function AdminTableToolbar({
  filters,
  searchPlaceholder = 'Search',
  children,
}: {
  filters: FilterDef[];
  searchPlaceholder?: string;
  children?: ReactNode;
}) {
  const { params, set } = useTableParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => {
    setQ(params.get('q') ?? '');
  }, [params]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: q || null }, { resetPage: true });
        }}
      >
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
          placeholder={searchPlaceholder}
          className="w-64"
          aria-label={searchPlaceholder}
        />
      </form>
      {filters.map((f) => (
        <Select
          key={f.key}
          value={params.get(f.key) ?? '__all'}
          onValueChange={(v) => {
            set({ [f.key]: v === '__all' ? null : v }, { resetPage: true });
          }}
        >
          <SelectTrigger className="w-44" aria-label={f.label}>
            <SelectValue placeholder={f.label} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All {f.label.toLowerCase()}</SelectItem>
            {f.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {[...params.keys()].some((k) => k !== 'page' && k !== 'sort') && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            set(Object.fromEntries([...params.keys()].filter((k) => k !== 'sort').map((k) => [k, null])));
          }}
        >
          Clear
        </Button>
      )}
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
  );
}
