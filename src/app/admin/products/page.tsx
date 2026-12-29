import Link from 'next/link';
import type { ProductStatus } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { getProductEditorRefs, listAdminProducts } from '@/features/catalog/admin-queries';
import { ProductsTable } from '@/components/admin/products/ProductsTable';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  const p = parseTableParams(await searchParams, {
    sortKeys: ['name', 'price', 'updatedAt', 'rating', 'sales'],
    filterKeys: ['status', 'categoryId', 'brandId', 'lowStock'] as const,
    defaultSort: { key: 'updatedAt', dir: 'desc' },
  });
  const [{ items, total }, refs] = await Promise.all([
    listAdminProducts({
      q: p.q ?? undefined,
      status: p.filters.status as ProductStatus | undefined,
      categoryId: p.filters.categoryId,
      brandId: p.filters.brandId,
      lowStock: p.filters.lowStock === '1',
      sort: p.sort,
      page: p.page,
    }),
    getProductEditorRefs(),
  ]);
  const canWrite = session.user.role !== 'STAFF';
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">Products</h1>
        {canWrite && (
          <Button asChild>
            <Link href="/admin/products/new">New product</Link>
          </Button>
        )}
      </div>
      <ProductsTable
        items={items}
        total={total}
        page={p.page}
        canWrite={canWrite}
        categories={refs.categories.map((c) => ({ value: c.id, label: c.path }))}
        brands={refs.brands.map((b) => ({ value: b.id, label: b.name }))}
      />
    </div>
  );
}
