import { NextResponse } from 'next/server';
import twilio from 'twilio';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { applyTwilioStatus } from '@/features/notifications/webhooks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text();
  const params = Object.fromEntries(new URLSearchParams(raw));
  const signature = req.headers.get('x-twilio-signature') ?? '';
  const url = `${env.NEXT_PUBLIC_APP_URL}/api/webhooks/twilio`;

  if (
    env.PROVIDER_MODE === 'live' &&
    !twilio.validateRequest(env.TWILIO_AUTH_TOKEN ?? '', signature, url, params)
  ) {
    logger.warn('twilio webhook signature invalid', { url });
    return new NextResponse('invalid signature', { status: 403 });
  }

  const messageSid = params.MessageSid ?? params.SmsSid;
  const messageStatus = params.MessageStatus ?? params.SmsStatus;
  if (!messageSid || !messageStatus) return new NextResponse('ok', { status: 200 });

  try {
    await applyTwilioStatus({
      messageSid,
      messageStatus,
      errorCode: params.ErrorCode ? Number(params.ErrorCode) : null,
    });
  } catch (err) {
    logger.error('twilio status handling failed', { err, messageSid });
  }
  return new NextResponse('ok', { status: 200 });
}
