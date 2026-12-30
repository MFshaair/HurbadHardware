import { requireRole } from '@/lib/auth-rbac';
import { loadAdminSettings } from '@/features/admin/settings-queries';
import { SettingsScreen } from '@/components/admin/settings/SettingsScreen';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  const session = await requireRole('ADMIN');
  const settings = await loadAdminSettings();
  return <SettingsScreen settings={settings} currentUserId={session.user.id} />;
}
