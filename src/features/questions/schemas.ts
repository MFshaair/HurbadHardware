import { z } from 'zod';

export const askQuestionSchema = z.object({
  productId: z.cuid2(),
  body: z.string().trim().min(10).max(500),
});

export const listQuestionsSchema = z.object({
  productId: z.cuid2(),
  page: z.coerce.number().int().min(1).default(1),
});
