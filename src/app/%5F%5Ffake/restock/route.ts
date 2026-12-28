import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { notifyBackInStock } from '@/features/stock-alerts';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Test-only restock trigger for the F6 back-in-stock journey; Phase 5's admin UI replaces this. */
export async function POST(req: Request): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const { slug, quantity } = (await req.json()) as { slug: string; quantity: number };
  const variant = await db.productVariant.findFirstOrThrow({
    where: { product: { slug }, inventory: { every: { onHand: 0 } } },
    select: { id: true },
  });
  await db.inventoryLevel.updateMany({
    where: { variantId: variant.id },
    data: { onHand: { increment: quantity } },
  });
  const result = await notifyBackInStock(variant.id);
  return NextResponse.json(result);
}
