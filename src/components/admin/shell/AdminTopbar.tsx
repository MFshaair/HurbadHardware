import type { Role } from '@prisma/client';
import { AdminCommandPalette } from './AdminCommandPalette';
import { AdminUserMenu } from './AdminUserMenu';

export interface AdminTopbarUser {
  name: string;
  role: Role;
  image: string | null;
}

export function AdminTopbar({ user }: { user: AdminTopbarUser }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-4 border-b border-hairline bg-card px-4 dark:border-hairline-dark">
      <div className="flex-1">
        <AdminCommandPalette />
      </div>
      <AdminUserMenu user={user} />
    </header>
  );
}
