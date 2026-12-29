import Link from 'next/link';
import Image from 'next/image';
import { requireRole } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminBrands } from '@/features/catalog/admin-queries';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export default async function AdminBrandsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole('MANAGER');
  const p = parseTableParams(await searchParams, { sortKeys: [], filterKeys: [] as const });
  const { items, total } = await listAdminBrands({ q: p.q ?? undefined, page: p.page });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">
          Brands <span className="text-base text-ink-2 dark:text-on-dark-2">({total})</span>
        </h1>
        <Button asChild>
          <Link href="/admin/brands/new">New brand</Link>
        </Button>
      </div>
      <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
        {items.map((b) => (
          <li key={b.id}>
            <Link
              href={`/admin/brands/${b.id}`}
              className="flex items-center gap-3 p-3 hover:bg-soft dark:hover:bg-night-3"
            >
              {b.logoUrl ? (
                <Image src={b.logoUrl} alt="" width={40} height={24} className="object-contain" />
              ) : (
                <div className="h-6 w-10 rounded bg-soft dark:bg-night-3" aria-hidden />
              )}
              <span className="font-medium">{b.name}</span>
              <code className="text-xs text-ink-3 dark:text-on-dark-3">{b.slug}</code>
              {b.isFeatured && <Badge>Featured</Badge>}
              {!b.isActive && <Badge variant="outline">Hidden</Badge>}
              <span className="ml-auto text-sm text-ink-2 dark:text-on-dark-2">
                {b.productCount} product(s)
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
