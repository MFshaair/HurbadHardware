import type { Role } from '@prisma/client';

export interface AdminTopbarUser {
  name: string;
  role: Role;
  image: string | null;
}

/** Minimal stand-in; replaced with the real topbar in Task 2. */
export function AdminTopbar({ user: _user }: { user: AdminTopbarUser }) {
  return <header className="border-line bg-surface flex h-14 items-center border-b px-4" />;
}
