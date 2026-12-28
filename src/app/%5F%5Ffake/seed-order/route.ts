import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Test-only lookup of the demo DELIVERED order seeded for a phone, for journeys 8-10. */
export async function GET(req: Request): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const phone = new URL(req.url).searchParams.get('phone') ?? '';
  const order = await db.order.findFirst({
    where: { contactPhone: phone, status: 'DELIVERED' },
    orderBy: { createdAt: 'desc' },
    select: { orderNumber: true },
  });
  return NextResponse.json(order ?? {});
}
