'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { adminAnswerQuestion, adminRejectQuestion } from '@/features/questions/admin-actions';
import { useTableParams } from '@/components/admin/data-table/useTableParams';
import type { AdminQuestionRowDTO } from '@/features/questions/admin-queries';

export function QuestionQueue({
  items,
  status,
  pendingCount,
}: {
  items: AdminQuestionRowDTO[];
  status: string;
  pendingCount: number;
}) {
  const router = useRouter();
  const { set } = useTableParams();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const answer = (id: string) => {
    startTransition(async () => {
      const res = await adminAnswerQuestion({ questionId: id, body: drafts[id] ?? '' });
      if (res.ok) {
        setDrafts((p) => ({ ...p, [id]: '' }));
        toast.success('Answer published');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const reject = (q: AdminQuestionRowDTO) => {
    const note = window.prompt(`Why is this question from ${q.author} rejected?`);
    if (!note) return;
    startTransition(async () => {
      const res = await adminRejectQuestion({ questionId: q.id, note });
      if (res.ok) {
        toast.success('Question rejected');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <div className="space-y-4">
      <Tabs
        value={status}
        onValueChange={(v) => {
          set({ status: v }, { resetPage: true });
        }}
      >
        <TabsList>
          <TabsTrigger value="PENDING">Pending ({pendingCount})</TabsTrigger>
          <TabsTrigger value="ANSWERED">Answered</TabsTrigger>
          <TabsTrigger value="REJECTED">Rejected</TabsTrigger>
        </TabsList>
      </Tabs>

      {items.length === 0 ? (
        <p className="text-sm text-ink-2 dark:text-on-dark-2">Nothing in this queue.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((q) => (
            <li
              key={q.id}
              className="space-y-2 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link href={`/admin/products/${q.productId}`} className="font-medium underline">
                  {q.productName}
                </Link>
                <span className="text-ink-2 dark:text-on-dark-2">{q.author}</span>
                <span className="ml-auto text-xs text-ink-2 dark:text-on-dark-2">
                  {new Date(q.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
                </span>
              </div>
              <p className="text-sm">{q.body}</p>
              {q.answers.map((a) => (
                <p key={a.id} className="rounded-md bg-soft p-2 text-sm dark:bg-night-3">
                  {a.body}
                  <span className="ml-2 text-xs text-ink-2 dark:text-on-dark-2">— {a.author}</span>
                </p>
              ))}
              {q.status === 'PENDING' && (
                <>
                  <Textarea
                    rows={3}
                    aria-label={`Answer for question from ${q.author}`}
                    value={drafts[q.id] ?? ''}
                    onChange={(e) => {
                      setDrafts((p) => ({ ...p, [q.id]: e.target.value }));
                    }}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={pending || (drafts[q.id] ?? '').trim().length < 2}
                      onClick={() => {
                        answer(q.id);
                      }}
                    >
                      Publish answer
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-danger"
                      disabled={pending}
                      onClick={() => {
                        reject(q);
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
