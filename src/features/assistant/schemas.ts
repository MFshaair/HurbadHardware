import { z } from 'zod';

/** 04-api-contracts.md §12 body: { conversationId?, message, context?: { productSlug? } }. */
export const chatRequestSchema = z.object({
  conversationId: z.string().min(1).max(40).optional(),
  message: z.string().trim().min(1).max(1000),
  context: z
    .object({
      productSlug: z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .max(120)
        .optional(),
    })
    .optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
