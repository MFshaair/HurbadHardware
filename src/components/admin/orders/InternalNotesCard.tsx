'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { adminAddInternalNote } from '@/features/orders/admin-actions';

export function InternalNotesCard({
  orderId,
  internalNotes,
}: {
  orderId: string;
  internalNotes: string | null;
}) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [pending, startTransition] = useTransition();
  const add = () => {
    startTransition(async () => {
      const res = await adminAddInternalNote({ orderId, note });
      if (res.ok) {
        setNote('');
        toast.success('Note added');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };
  return (
    <section className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Internal notes</h2>
      <pre className="max-h-48 overflow-y-auto rounded-md bg-soft p-2 text-xs whitespace-pre-wrap dark:bg-night-3">
        {internalNotes ?? 'No notes yet.'}
      </pre>
      <Textarea
        rows={3}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
        }}
        aria-label="New internal note"
        placeholder="Visible to staff only"
      />
      <Button
        size="sm"
        disabled={pending || !note.trim()}
        onClick={() => {
          add();
        }}
      >
        Add note
      </Button>
    </section>
  );
}
