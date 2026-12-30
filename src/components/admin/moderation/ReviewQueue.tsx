'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { adminModerateReview } from '@/features/reviews/admin-actions';
import { useTableParams } from '@/components/admin/data-table/useTableParams';
import type { AdminReviewRowDTO } from '@/features/reviews/admin-queries';

export function ReviewQueue({
  items,
  status,
  pendingCount,
}: {
  items: AdminReviewRowDTO[];
  status: string;
  pendingCount: number;
}) {
  const router = useRouter();
  const { set } = useTableParams();
  const [pending, startTransition] = useTransition();

  const moderate = (review: AdminReviewRowDTO, next: 'APPROVED' | 'REJECTED') => {
    const note =
      next === 'REJECTED'
        ? (window.prompt(`Why is this review from ${review.author} rejected?`) ?? undefined)
        : undefined;
    if (next === 'REJECTED' && !note) return;
    startTransition(async () => {
      const res = await adminModerateReview({ reviewId: review.id, status: next, ...(note ? { note } : {}) });
      if (res.ok) {
        toast.success(`Review ${next.toLowerCase()}`);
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
          <TabsTrigger value="APPROVED">Approved</TabsTrigger>
          <TabsTrigger value="REJECTED">Rejected</TabsTrigger>
        </TabsList>
      </Tabs>

      {items.length === 0 ? (
        <p className="text-sm text-ink-2 dark:text-on-dark-2">Nothing in this queue.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li
              key={r.id}
              className="space-y-2 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex items-center gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      size={14}
                      className={i < r.rating ? 'fill-accent text-accent' : 'text-ink-3 dark:text-on-dark-3'}
                      aria-hidden
                    />
                  ))}
                </span>
                <Link href={`/admin/products/${r.productId}`} className="font-medium underline">
                  {r.productName}
                </Link>
                <span className="text-ink-2 dark:text-on-dark-2">{r.author}</span>
                {r.isVerifiedPurchase && <Badge variant="secondary">Verified purchase</Badge>}
                <span className="ml-auto text-xs text-ink-2 dark:text-on-dark-2">
                  {new Date(r.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
                </span>
              </div>
              {r.title && <p className="font-medium">{r.title}</p>}
              <p className="text-sm">{r.body}</p>
              {r.imageUrls.length > 0 && (
                <div className="flex gap-2">
                  {r.imageUrls.map((url) => (
                    <Image
                      key={url}
                      src={url}
                      alt=""
                      width={96}
                      height={96}
                      className="rounded-md bg-soft object-cover dark:bg-night-3"
                    />
                  ))}
                </div>
              )}
              {r.moderationNote && (
                <p className="text-xs text-ink-2 dark:text-on-dark-2">Moderation note: {r.moderationNote}</p>
              )}
              <div className="flex gap-2">
                {r.status !== 'APPROVED' && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      moderate(r, 'APPROVED');
                    }}
                  >
                    Approve
                  </Button>
                )}
                {r.status !== 'REJECTED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-danger"
                    disabled={pending}
                    onClick={() => {
                      moderate(r, 'REJECTED');
                    }}
                  >
                    Reject
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
