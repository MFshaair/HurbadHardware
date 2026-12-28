'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const GOTO: Record<string, string> = {
  o: '/admin/orders',
  p: '/admin/products',
  c: '/admin/customers',
  i: '/admin/inventory',
  d: '/admin',
};

function isEditable(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function AdminShortcuts() {
  const router = useRouter();
  const pendingG = useRef<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('admin-global-search')?.focus();
        return;
      }
      if (pendingG.current !== null && Date.now() - pendingG.current < 1000) {
        pendingG.current = null;
        const href = GOTO[e.key];
        if (href) {
          e.preventDefault();
          router.push(href);
        }
        return;
      }
      if (e.key === 'g') pendingG.current = Date.now();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [router]);
  return null;
}
