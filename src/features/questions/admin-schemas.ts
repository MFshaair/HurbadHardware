import { z } from 'zod';

export const answerQuestionSchema = z.object({
  questionId: z.cuid2(),
  body: z.string().trim().min(2).max(2000),
});
export const rejectQuestionSchema = z.object({
  questionId: z.cuid2(),
  note: z.string().trim().max(300).optional(),
});
export const adminListQuestionsSchema = z.object({
  status: z.enum(['PENDING', 'ANSWERED', 'REJECTED']).default('PENDING'),
  page: z.number().int().min(1).default(1),
});
export type AdminListQuestionsInput = z.infer<typeof adminListQuestionsSchema>;
