'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { Role } from '@prisma/client';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { navForRole } from './nav';

export function AdminSidebar({ role }: { role: Role }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const items = navForRole(role);
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-hairline bg-card md:flex dark:border-hairline-dark',
        collapsed ? 'w-14' : 'w-60',
      )}
      aria-label="Admin navigation"
    >
      <div className="flex h-14 items-center justify-between px-3">
        {!collapsed && <span className="font-display text-lg">Hurbad Admin</span>}
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => {
            setCollapsed((c) => !c);
          }}
          className="rounded-md p-1 hover:bg-soft dark:hover:bg-night-3"
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <nav className="flex-1 space-y-1 px-2">
        {items.map((n) => {
          const active = n.href === '/admin' ? pathname === '/admin' : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              title={n.label}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md px-2 py-2 text-sm',
                active
                  ? 'bg-primary-tint text-primary-deep'
                  : 'text-ink-2 hover:bg-soft hover:text-ink dark:text-on-dark-2 dark:hover:bg-night-3 dark:hover:text-on-dark',
              )}
            >
              <n.icon size={18} />
              {!collapsed && <span className="flex-1">{n.label}</span>}
              {!collapsed && n.shortcut && <kbd className="font-mono text-xs text-ink-4">{n.shortcut}</kbd>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
