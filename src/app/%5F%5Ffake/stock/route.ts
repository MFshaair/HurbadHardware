import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Test-only: sets (not increments) a variant's stock to an exact value in every warehouse it has
 * an InventoryLevel row for. Journeys that need a deterministic starting stock level (e.g. F6's
 * "this variant is out of stock") call this first, so the test is independent of what an earlier
 * run of the same spec (desktop vs mobile) left the variant at.
 */
export async function POST(req: Request): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const { sku, onHand } = (await req.json()) as { sku: string; onHand: number };
  const variant = await db.productVariant.findUniqueOrThrow({ where: { sku }, select: { id: true } });
  const result = await db.inventoryLevel.updateMany({ where: { variantId: variant.id }, data: { onHand } });
  return NextResponse.json(result);
}
