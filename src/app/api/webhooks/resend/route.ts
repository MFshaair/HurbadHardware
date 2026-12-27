import { NextResponse } from 'next/server';
import { Webhook } from 'svix';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { applyResendEvent } from '@/features/notifications/webhooks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

interface ResendEvent {
  type: string;
  data: { email_id: string };
}

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text();
  if (env.PROVIDER_MODE === 'live') {
    try {
      const headers = {
        'svix-id': req.headers.get('svix-id') ?? '',
        'svix-timestamp': req.headers.get('svix-timestamp') ?? '',
        'svix-signature': req.headers.get('svix-signature') ?? '',
      };
      // svix@2's verify() only checks the signature (throws on failure) and returns nothing —
      // it no longer parses and hands back the body, unlike the version the plan assumed.
      new Webhook(env.RESEND_WEBHOOK_SECRET ?? '').verify(raw, headers);
    } catch (err) {
      logger.warn('resend webhook signature invalid', { err });
      return new NextResponse('invalid signature', { status: 403 });
    }
  }
  const event = JSON.parse(raw) as ResendEvent;

  try {
    await applyResendEvent({ type: event.type, emailId: event.data.email_id });
  } catch (err) {
    logger.error('resend event handling failed', { err, type: event.type });
  }
  return NextResponse.json({ ok: true });
}
