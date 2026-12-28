import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Test-only: deletes a user's review of a product, so the review-submission journey can run
 * again for the same (phone, product) pair — the desktop and mobile projects both run the same
 * spec against the same database, and submitReviewService rejects a second review outright
 * (REVIEW_ALREADY_EXISTS), so without this the second project to run would fail deterministically.
 */
export async function POST(req: Request): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const { phone, slug } = (await req.json()) as { phone: string; slug: string };
  const result = await db.review.deleteMany({
    where: { user: { phone }, product: { slug } },
  });
  return NextResponse.json(result);
}
