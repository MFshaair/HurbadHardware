import '@/app/globals.css';

import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { getAdminSession } from '@/lib/auth-rbac';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { AdminSidebar } from '@/components/admin/shell/AdminSidebar';
import { AdminTopbar } from '@/components/admin/shell/AdminTopbar';
import { AdminShortcuts } from '@/components/admin/shell/AdminShortcuts';
import { Toaster } from '@/components/ui/sonner';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hurbad Admin', robots: { index: false, follow: false } };

// `/admin` is a sibling of the `[locale]` segment under the pass-through root layout
// (src/app/layout.tsx), not nested inside it, so it needs its own <html>/<body> and
// ThemeProvider — the [locale] layout's wrapper never renders for this route tree.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();
  const role = session.user.role;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ThemeProvider nonce={nonce}>
          <div className="flex min-h-screen bg-cream text-ink dark:bg-night dark:text-on-dark">
            {/*
              A nested layout (e.g. the packing-slip print view) cannot opt out of this layout's
              own chrome in the App Router — a child route is always rendered inside its parent
              layout's JSX, never in its place. The sidebar/topbar/shortcuts are made print:hidden
              here so a page like the packing slip, which needs a bare print-only sheet, can print
              cleanly without them, instead of (impossibly) trying to skip this layout entirely.
            */}
            <div className="print:hidden">
              <AdminSidebar role={role} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="print:hidden">
                <AdminTopbar
                  user={{
                    name: session.user.name ?? session.user.email ?? 'Staff',
                    role,
                    image: session.user.image ?? null,
                  }}
                />
              </div>
              <main id="admin-main" className="flex-1 p-4 md:p-6 print:p-0">
                {children}
              </main>
            </div>
            <div className="print:hidden">
              <AdminShortcuts />
            </div>
            <Toaster position="top-right" richColors />
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
