import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { storage } from '@/lib/providers';
import { rateLimit } from '@/lib/ratelimit';
import { ROLE_RANK } from '@/lib/action';
import {
  EXTENSION,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_MAX_BYTES,
  signUploadSchema,
} from '@/features/media/schemas';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const STAFF_PURPOSES = new Set(['product', 'brand', 'banner']);

function fail(code: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error: { code, message: code } }, { status });
}

export async function POST(req: Request): Promise<Response> {
  const parsed = signUploadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('VALIDATION_ERROR', 400);
  const input = parsed.data;

  const session = await auth();
  if (!session) return fail('UNAUTHENTICATED', 401);
  const userId = session.user.id;
  // 04 §11: staff for product|brand|banner, user for review.
  if (STAFF_PURPOSES.has(input.purpose) && ROLE_RANK[session.user.role] < ROLE_RANK.STAFF) {
    return fail('FORBIDDEN', 403);
  }

  if (!(UPLOAD_CONTENT_TYPES as readonly string[]).includes(input.contentType)) {
    return fail('UPLOAD_TYPE_INVALID', 400);
  }
  if (input.sizeBytes > UPLOAD_MAX_BYTES) return fail('UPLOAD_TOO_LARGE', 400);
  const contentType = input.contentType as keyof typeof EXTENSION;

  const { success } = await rateLimit('upload:user', userId);
  if (!success) return fail('RATE_LIMITED', 429);

  let key: string;
  if (input.purpose === 'review') {
    if (input.productId === undefined) return fail('VALIDATION_ERROR', 400);
    // The customer must be uploading against a real product; the key is namespaced by product
    // and user so one customer can never overwrite another customer's image.
    const product = await db.product.findFirst({
      where: { id: input.productId, deletedAt: null },
      select: { id: true },
    });
    if (!product) return fail('NOT_FOUND', 404);
    key = `reviews/${product.id}/${userId}/${randomBytes(8).toString('hex')}.${EXTENSION[contentType]}`;
  } else {
    key = `${input.purpose}s/${randomBytes(12).toString('hex')}.${EXTENSION[contentType]}`;
  }

  const { url } = await storage.presignUpload(key, input.contentType, UPLOAD_MAX_BYTES);
  return NextResponse.json({ url, key, publicUrl: storage.publicUrl(key) });
}
