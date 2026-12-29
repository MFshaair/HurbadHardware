import { requireRole } from '@/lib/auth-rbac';
import { listAdminCategories, listAttributeSets } from '@/features/catalog/admin-queries';
import { CategoryTree } from '@/components/admin/categories/CategoryTree';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  await requireRole('MANAGER');
  const [roots, attributeSets] = await Promise.all([listAdminCategories(), listAttributeSets()]);
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Categories</h1>
      <p className="text-sm text-ink-2 dark:text-on-dark-2">
        Drag a category onto another to reparent it, or use the arrows to reorder siblings. Paths are
        rewritten automatically for every descendant.
      </p>
      <CategoryTree roots={roots} attributeSets={attributeSets} />
    </div>
  );
}
