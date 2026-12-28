import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { displayAuthorName } from '@/features/reviews';
import type { QuestionDTO } from './dto';

export const QUESTIONS_PAGE_SIZE = 10;

export async function askQuestionService(
  userId: string,
  productId: string,
  body: string,
): Promise<QuestionDTO> {
  const product = await db.product.findFirst({
    where: { id: productId, deletedAt: null },
    select: { id: true },
  });
  if (!product) throw new AppError('NOT_FOUND', 'Product not found', undefined, 404);
  const created = await db.question.create({
    data: { productId, userId, body, status: 'PENDING' },
    include: { user: { select: { name: true } } },
  });
  return {
    id: created.id,
    body: created.body,
    authorName: displayAuthorName(created.user.name),
    createdAt: created.createdAt.toISOString(),
    answers: [],
  };
}
