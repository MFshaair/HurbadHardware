import { z } from 'zod';

export const globalSearchSchema = z.object({ q: z.string().trim().min(2).max(80) });
