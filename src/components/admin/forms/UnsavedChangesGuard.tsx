'use client';

import { useEffect } from 'react';

/** 09-admin.md §4: unsaved-changes guard on navigation. */
export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  useEffect(() => {
    if (!dirty) return;
    // e.returnValue is deprecated; e.preventDefault() alone is enough in every evergreen browser
    // to trigger the generic "leave site?" prompt (the custom message it used to show is itself
    // ignored by browsers now, regardless of which API sets it).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement | null)?.closest('a');
      if (!anchor || anchor.target === '_blank') return;
      if (!window.confirm('You have unsaved changes. Leave this page?')) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
  return null;
}
