import { handleWebhook } from '@/features/payments';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: Request): Promise<Response> {
  return handleWebhook('TELEBIRR', req);
}
