'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { adminAddCustomerNote } from '@/features/users/admin-actions';
import type { AdminCustomerDetailDTO } from '@/features/users/admin-queries';

export function CustomerNotes({ userId, notes }: { userId: string; notes: AdminCustomerDetailDTO['notes'] }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [pending, startTransition] = useTransition();
  const add = () => {
    startTransition(async () => {
      const res = await adminAddCustomerNote({ userId, body });
      if (res.ok) {
        setBody('');
        toast.success('Note added');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };
  return (
    <section className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Staff notes</h2>
      <ul className="space-y-2 text-sm">
        {notes.length === 0 ? (
          <li className="text-ink-2 dark:text-on-dark-2">No notes yet.</li>
        ) : (
          notes.map((n) => (
            <li key={n.id}>
              <p>{n.body}</p>
              <p className="text-xs text-ink-2 dark:text-on-dark-2">
                {n.author} · {new Date(n.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
              </p>
            </li>
          ))
        )}
      </ul>
      <Textarea
        rows={3}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
        }}
        aria-label="New customer note"
      />
      <Button
        size="sm"
        disabled={pending || !body.trim()}
        onClick={() => {
          add();
        }}
      >
        Add note
      </Button>
    </section>
  );
}
