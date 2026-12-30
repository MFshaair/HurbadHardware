import { requireRole } from '@/lib/auth-rbac';
import { listAdminContent } from '@/features/content/admin-queries';
import { ContentScreen } from '@/components/admin/content/ContentScreen';

export const dynamic = 'force-dynamic';

export default async function AdminContentPage() {
  await requireRole('MANAGER');
  const { banners, collections, pages, productOptions } = await listAdminContent();
  return (
    <ContentScreen
      banners={banners}
      collections={collections}
      pages={pages}
      productOptions={productOptions}
    />
  );
}
