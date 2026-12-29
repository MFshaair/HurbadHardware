import { requireRole } from '@/lib/auth-rbac';
import { listAdminAttributes, listAdminAttributeSets } from '@/features/catalog/admin-queries';
import { AttributesScreen } from '@/components/admin/attributes/AttributesScreen';

export const dynamic = 'force-dynamic';

export default async function AdminAttributesPage() {
  await requireRole('MANAGER');
  const [attributes, sets] = await Promise.all([listAdminAttributes(), listAdminAttributeSets()]);
  return <AttributesScreen attributes={attributes} sets={sets} />;
}
