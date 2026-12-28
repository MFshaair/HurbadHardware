'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { adminGlobalSearch } from '@/features/admin/admin-actions';
import type { GlobalSearchDTO } from '@/features/admin/search';

const EMPTY: GlobalSearchDTO = { orders: [], products: [], customers: [] };

export function AdminCommandPalette() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<GlobalSearchDTO>(EMPTY);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(EMPTY);
      return;
    }
    const t = setTimeout(() => {
      startTransition(async () => {
        const r = await adminGlobalSearch({ q });
        if (r.ok) setResults(r.data);
      });
    }, 200);
    return () => {
      clearTimeout(t);
    };
  }, [q]);

  const go = (href: string) => {
    setOpen(false);
    setQ('');
    router.push(href);
  };
  const hasAny = results.orders.length + results.products.length + results.customers.length > 0;

  return (
    <Command
      shouldFilter={false}
      className="relative max-w-xl overflow-visible rounded-md border border-hairline bg-cream dark:border-hairline-dark dark:bg-night-2"
    >
      <CommandInput
        id="admin-global-search"
        value={q}
        onValueChange={setQ}
        onFocus={() => {
          setOpen(true);
        }}
        onBlur={() =>
          setTimeout(() => {
            setOpen(false);
          }, 150)
        }
        placeholder="Search orders, products, customers  (/)"
        aria-label="Global search"
      />
      {open && q.trim().length >= 2 && (
        <CommandList className="absolute top-full left-0 z-30 mt-1 w-full rounded-md border border-hairline bg-card shadow-2 dark:border-hairline-dark">
          {!pending && !hasAny && <CommandEmpty>No results</CommandEmpty>}
          {results.orders.length > 0 && (
            <CommandGroup heading="Orders">
              {results.orders.map((o) => (
                <CommandItem
                  key={o.id}
                  value={`order-${o.id}`}
                  onSelect={() => {
                    go(`/admin/orders/${o.id}`);
                  }}
                >
                  <span className="font-mono">{o.orderNumber}</span>
                  <span className="ml-2 text-ink-2 dark:text-on-dark-2">
                    {o.contactName} · {o.contactPhone}
                  </span>
                  <span className="ml-auto text-xs">{o.status}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {results.products.length > 0 && (
            <CommandGroup heading="Products">
              {results.products.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`product-${p.id}`}
                  onSelect={() => {
                    go(`/admin/products/${p.id}`);
                  }}
                >
                  {p.name}
                  <span className="ml-2 font-mono text-ink-2 dark:text-on-dark-2">{p.sku}</span>
                  <span className="ml-auto text-xs">{p.status}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {results.customers.length > 0 && (
            <CommandGroup heading="Customers">
              {results.customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`customer-${c.id}`}
                  onSelect={() => {
                    go(`/admin/customers/${c.id}`);
                  }}
                >
                  {c.name ?? '—'}
                  <span className="ml-2 text-ink-2 dark:text-on-dark-2">{c.phone ?? c.email}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      )}
    </Command>
  );
}
