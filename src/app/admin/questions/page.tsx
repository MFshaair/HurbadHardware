import type { QuestionStatus } from '@prisma/client';
import { getAdminSession } from '@/lib/auth-rbac';
import { parseTableParams } from '@/features/admin/table-params';
import { listAdminQuestions } from '@/features/questions/admin-queries';
import { QuestionQueue } from '@/components/admin/moderation/QuestionQueue';

export const dynamic = 'force-dynamic';

export default async function AdminQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await getAdminSession();
  const p = parseTableParams(await searchParams, { sortKeys: [], filterKeys: ['status'] as const });
  const status = (p.filters.status ?? 'PENDING') as QuestionStatus;
  const { items, pendingCount } = await listAdminQuestions({ status, page: p.page });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Questions</h1>
      <QuestionQueue items={items} status={status} pendingCount={pendingCount} />
    </div>
  );
}
