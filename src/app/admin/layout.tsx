import type { ReactNode } from 'react';
import { getAdminSession } from '@/lib/auth-rbac';
import { AdminSidebar } from '@/components/admin/shell/AdminSidebar';
import { AdminTopbar } from '@/components/admin/shell/AdminTopbar';
import { AdminShortcuts } from '@/components/admin/shell/AdminShortcuts';
import { Toaster } from '@/components/ui/sonner';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hurbad Admin', robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();
  const role = session.user.role;
  return (
    <div className="bg-bg flex min-h-screen text-ink">
      <AdminSidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar
          user={{
            name: session.user.name ?? session.user.email ?? 'Staff',
            role,
            image: session.user.image ?? null,
          }}
        />
        <main id="admin-main" className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
      <AdminShortcuts />
      <Toaster position="top-right" richColors />
    </div>
  );
}
