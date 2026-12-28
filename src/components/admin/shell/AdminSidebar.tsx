import type { Role } from '@prisma/client';

/** Minimal stand-in; replaced with the real sidebar in Task 2. */
export function AdminSidebar({ role: _role }: { role: Role }) {
  return <aside className="border-line bg-surface hidden w-60 shrink-0 border-r md:block" />;
}
