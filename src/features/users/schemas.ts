import { z } from 'zod';

export const requestAccountDeletionSchema = z.object({ confirm: z.literal(true) });
