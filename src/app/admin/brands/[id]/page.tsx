import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth-rbac';
import { getAdminBrand } from '@/features/catalog/admin-queries';
import { BrandEditor } from '@/components/admin/brands/BrandEditor';

export const dynamic = 'force-dynamic';

export default async function AdminBrandPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('MANAGER');
  const { id } = await params;
  if (id === 'new') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl">New brand</h1>
        <BrandEditor
          initial={{
            slug: '',
            name: '',
            logoKey: null,
            logoUrl: null,
            description: null,
            websiteUrl: null,
            isFeatured: false,
            isActive: true,
          }}
        />
      </div>
    );
  }
  const brand = await getAdminBrand(id);
  if (!brand) notFound();
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">{brand.name}</h1>
      <BrandEditor initial={brand} />
    </div>
  );
}
