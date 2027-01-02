'use server';

import { z } from 'zod';
import { createAction } from '@/lib/action';
import { getDashboard } from './dashboard-queries';

export const adminGetDashboard = createAction({
  schema: z.object({}),
  auth: 'staff',
  handler: async () => getDashboard(),
});
