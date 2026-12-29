import type { Locale } from '@prisma/client';
import type { z } from 'zod';
import { chatRequestSchema, runAssistantTurn } from '@/features/assistant';
import { COOKIES } from '@/lib/cookies';
import { fail } from '@/lib/errors';
import { auth } from '@/lib/auth';
import { isCurrencyCode, isLocale, normaliseCountry } from '@/lib/geo';
import { logger } from '@/lib/logger';
import { formatSse } from '@/lib/sse';

// ADR-001 permits a Route Handler for AI streaming only.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function badRequest(message: string, fieldErrors?: Record<string, string[]>): Response {
  return Response.json(fail({ code: 'VALIDATION_ERROR', message, fieldErrors }), { status: 400 });
}

function fieldErrorsOf(err: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export async function POST(req: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return badRequest('Body must be JSON');
  }

  const parsed = chatRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest('Invalid request', fieldErrorsOf(parsed.error));
  }

  const session = await auth();
  const userId = session?.user.id ?? null;
  const cartToken = readCookie(req, COOKIES.cart);
  const sessionKey = userId ?? cartToken;
  if (!sessionKey) return badRequest('Missing session');

  const country = normaliseCountry(readCookie(req, COOKIES.country));
  const cookieCurrency = readCookie(req, COOKIES.currency);
  const currency = isCurrencyCode(cookieCurrency) ? cookieCurrency : 'USD';
  const cookieLocale = readCookie(req, COOKIES.locale);
  const locale: Locale = isLocale(cookieLocale) ? cookieLocale : 'en';

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runAssistantTurn({
          message: parsed.data.message,
          conversationId: parsed.data.conversationId ?? null,
          sessionKey,
          userId,
          locale,
          currency,
          country,
          productSlug: parsed.data.context?.productSlug,
          signal: req.signal,
        })) {
          const { type, ...payload } = event;
          controller.enqueue(encoder.encode(formatSse(type, payload)));
        }
      } catch (err) {
        logger.error('ai chat stream failed', { err });
        controller.enqueue(
          encoder.encode(formatSse('error', { code: 'INTERNAL', message: 'Stream failed' })),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
