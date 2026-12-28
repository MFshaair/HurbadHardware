import { z } from 'zod';

export const globalSearchSchema = z.object({ q: z.string().trim().min(2).max(80) });

export const auditListSchema = z.object({
  entityType: z.string().trim().max(40).optional(),
  entityId: z.string().trim().max(40).optional(),
  actorId: z.string().optional(),
  action: z.enum(['CREATE', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'LOGIN', 'EXPORT']).optional(),
  page: z.number().int().min(1).default(1),
});
