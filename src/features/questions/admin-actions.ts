'use server';

import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { statusChange } from '@/features/admin/audit';
import { answerQuestionSchema, rejectQuestionSchema } from './admin-schemas';
import { answerQuestion, rejectQuestion } from './service';

export const adminAnswerQuestion = createAction({
  schema: answerQuestionSchema,
  auth: 'staff',
  audit: { entityType: 'Question', action: 'STATUS_CHANGE', entityId: (input) => input.questionId },
  handler: async (input, ctx) => {
    const { before, question, answer } = await answerQuestion(input, ctx.userId ?? '');
    ctx.audit.setBefore({ status: before.status });
    ctx.audit.setAfter({
      ...statusChange(before.status, question.status, null),
      answerId: answer.id,
      body: input.body,
    });
    revalidateTag(`product:${question.productId}`);
    return { id: question.id, answerId: answer.id };
  },
});

export const adminRejectQuestion = createAction({
  schema: rejectQuestionSchema,
  auth: 'staff',
  audit: { entityType: 'Question', action: 'STATUS_CHANGE', entityId: (input) => input.questionId },
  handler: async (input, ctx) => {
    const { before, after, productId } = await rejectQuestion(input.questionId);
    ctx.audit.setBefore({ status: before });
    ctx.audit.setAfter(statusChange(before, after, input.note ?? null));
    revalidateTag(`product:${productId}`);
    return { status: after };
  },
});
