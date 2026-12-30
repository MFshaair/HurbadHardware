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

export async function answerQuestion(input: { questionId: string; body: string }, staffUserId: string) {
  return db.$transaction(async (tx) => {
    const question = await tx.question.findUnique({ where: { id: input.questionId } });
    if (!question) throw new AppError('NOT_FOUND', 'Question not found', undefined, 404);
    const answer = await tx.answer.create({
      data: { questionId: question.id, userId: staffUserId, body: input.body, isPublished: true },
    });
    const updated = await tx.question.update({ where: { id: question.id }, data: { status: 'ANSWERED' } });
    return { before: question, question: updated, answer };
  });
}

export async function rejectQuestion(questionId: string) {
  const before = await db.question.findUnique({
    where: { id: questionId },
    select: { status: true, productId: true },
  });
  if (!before) throw new AppError('NOT_FOUND', 'Question not found', undefined, 404);
  const after = await db.question.update({ where: { id: questionId }, data: { status: 'REJECTED' } });
  return { before: before.status, after: after.status, productId: after.productId };
}
