import type { QuestionStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from '@/features/admin/table-params';

export interface AdminQuestionRowDTO {
  id: string;
  productId: string;
  productName: string;
  body: string;
  status: QuestionStatus;
  author: string;
  createdAt: string;
  answers: { id: string; body: string; author: string; createdAt: string }[];
}

export async function listAdminQuestions(p: {
  status: QuestionStatus;
  page: number;
}): Promise<{ items: AdminQuestionRowDTO[]; total: number; pendingCount: number }> {
  const where = { status: p.status };
  const [rows, total, pendingCount] = await Promise.all([
    db.question.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      ...skipTake(p.page),
      include: {
        product: { select: { id: true, name: true } },
        user: { select: { name: true, phone: true, email: true } },
        answers: {
          orderBy: { createdAt: 'asc' },
          include: { user: { select: { name: true, email: true } } },
        },
      },
    }),
    db.question.count({ where }),
    db.question.count({ where: { status: 'PENDING' } }),
  ]);
  return {
    items: rows.map((q): AdminQuestionRowDTO => ({
      id: q.id,
      productId: q.product.id,
      productName: q.product.name,
      body: q.body,
      status: q.status,
      author: q.user.name ?? q.user.phone ?? q.user.email ?? 'customer',
      createdAt: q.createdAt.toISOString(),
      answers: q.answers.map((a) => ({
        id: a.id,
        body: a.body,
        author: a.user.name ?? a.user.email ?? 'staff',
        createdAt: a.createdAt.toISOString(),
      })),
    })),
    total,
    pendingCount,
  };
}
