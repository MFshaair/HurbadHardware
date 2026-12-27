import type { OrderStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { transition } from '@/features/orders';
import { captureCodPayment } from '@/features/payments';
import { fakeModeOr404 } from '../guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Test-only staff console for the Playwright journeys; Phase 5 replaces its use with the real admin UI. */
export async function POST(req: Request): Promise<Response> {
  const blocked = fakeModeOr404();
  if (blocked) return blocked;

  const body = (await req.json()) as { orderNumber?: string; to?: string; captureCod?: boolean };
  if (!body.orderNumber) return new Response(JSON.stringify({ ok: false }), { status: 400 });
  const order = await db.order.findUnique({ where: { orderNumber: body.orderNumber } });
  if (!order) return new Response(JSON.stringify({ ok: false }), { status: 404 });
  const staff = await db.user.findFirstOrThrow({
    where: { role: { in: ['STAFF', 'MANAGER', 'ADMIN'] } },
    orderBy: { createdAt: 'asc' },
  });

  if (body.captureCod === true) await captureCodPayment({ orderId: order.id, actorId: staff.id });
  if (body.to) {
    await transition({
      orderId: order.id,
      to: body.to as OrderStatus,
      actor: { kind: 'staff', userId: staff.id, role: staff.role },
    });
  }

  const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
  return new Response(JSON.stringify({ ok: true, status: after.status }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
