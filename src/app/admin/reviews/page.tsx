import type { ReviewStatus } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminReviews } from '@/features/reviews/admin-queries';
import { ReviewQueue } from '@/components/admin/moderation/ReviewQueue';

export const dynamic = 'force-dynamic';

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await getAdminSession();
  const p = parseTableParams(await searchParams, { sortKeys: [], filterKeys: ['status'] as const });
  const status = (p.filters.status ?? 'PENDING') as ReviewStatus;
  const { items, pendingCount } = await listAdminReviews({ status, page: p.page });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Reviews</h1>
      <ReviewQueue items={items} status={status} pendingCount={pendingCount} />
    </div>
  );
}
