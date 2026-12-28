'use server';

import { createAction } from '@/lib/action';
import { askQuestionSchema, listQuestionsSchema } from './schemas';
import { askQuestionService } from './service';
import { listQuestionsQuery } from './queries';

export const askQuestion = createAction({
  schema: askQuestionSchema,
  auth: 'user',
  ratelimit: { key: 'question:user', limit: 5, windowSeconds: 86_400, by: 'user' },
  handler: (input, ctx) => {
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return askQuestionService(ctx.userId, input.productId, input.body);
  },
});

export const listQuestions = createAction({
  schema: listQuestionsSchema,
  auth: 'public',
  handler: (input) => listQuestionsQuery(input),
});
