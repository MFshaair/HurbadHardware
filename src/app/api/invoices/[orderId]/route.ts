import { db } from '@/lib/db';
import { resolveRequestContext } from '@/lib/action-context';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getStorage } from '@/lib/providers';
import { assertOrderAccess, getOrderByNumber } from '@/features/orders';
import { renderInvoicePdf } from '@/features/orders/invoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

const notFound = () => new Response('Not found', { status: 404 });

async function storeDetails(): Promise<{ name: string; whatsapp: string; email: string }> {
  const rows = await db.setting.findMany({
    where: { key: { in: ['store.name', 'store.supportWhatsapp', 'store.supportEmail'] } },
  });
  const get = (key: string, fallback: string) => {
    const value = rows.find((r) => r.key === key)?.value;
    return typeof value === 'string' ? value : fallback;
  };
  return {
    name: get('store.name', 'Hurbad Hardware'),
    whatsapp: get('store.supportWhatsapp', ''),
    email: get('store.supportEmail', ''),
  };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ orderId: string }> },
): Promise<Response> {
  const { orderId } = await params;
  const ctx = await resolveRequestContext();

  const head = await db.order.findUnique({
    where: { id: orderId },
    select: { orderNumber: true, userId: true, guestToken: true, id: true, invoiceKey: true, paidAt: true },
  });
  if (!head) return notFound();
  try {
    assertOrderAccess(head, { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken });
  } catch (e) {
    if (e instanceof AppError) return notFound();
    throw e;
  }

  const storage = getStorage();
  const filename = `${head.orderNumber}.pdf`;
  const key = `invoices/${filename}`;
  const isPaid = head.paidAt !== null;

  if (head.invoiceKey !== null && isPaid) {
    try {
      const cached = await storage.get(head.invoiceKey);
      return pdfResponse(cached, filename);
    } catch (e) {
      logger.warn('cached invoice missing, re-rendering', { orderId, key: head.invoiceKey, err: e });
    }
  }

  const aggregate = await getOrderByNumber(head.orderNumber);
  if (!aggregate) return notFound();
  const body = await renderInvoicePdf({
    order: aggregate,
    store: await storeDetails(),
    locale: aggregate.locale,
  });

  // 05 §9: only cache the invoice of a paid order — an unpaid one can still change.
  if (isPaid) {
    await storage.put(key, body, 'application/pdf');
    await db.order.update({ where: { id: head.id }, data: { invoiceKey: key } });
  }
  return pdfResponse(body, filename);
}

function pdfResponse(body: Buffer, filename: string): Response {
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}
