import { db } from '@/lib/db';
import { displayAuthorName } from '@/features/reviews';
import type { QuestionDTO } from './dto';
import { QUESTIONS_PAGE_SIZE } from './service';

/** 04 §10: answered questions only, each with only its published answers. */
export async function listQuestionsQuery(input: {
  productId: string;
  page: number;
}): Promise<{ items: QuestionDTO[]; total: number }> {
  const where = { productId: input.productId, status: 'ANSWERED' as const };
  const [rows, total] = await Promise.all([
    db.question.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (input.page - 1) * QUESTIONS_PAGE_SIZE,
      take: QUESTIONS_PAGE_SIZE,
      include: {
        user: { select: { name: true } },
        answers: {
          where: { isPublished: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, body: true, createdAt: true },
        },
      },
    }),
    db.question.count({ where }),
  ]);
  return {
    total,
    items: rows.map((q) => ({
      id: q.id,
      body: q.body,
      authorName: displayAuthorName(q.user.name),
      createdAt: q.createdAt.toISOString(),
      answers: q.answers.map((a) => ({ id: a.id, body: a.body, createdAt: a.createdAt.toISOString() })),
    })),
  };
}
