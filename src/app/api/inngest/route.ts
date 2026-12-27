import { serve } from 'inngest/next';
import { inngest } from '@/lib/inngest/client';
import { functions } from '@/lib/inngest/functions';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const { GET, POST, PUT } = serve({ client: inngest, functions, signingKey: env.INNGEST_SIGNING_KEY });
