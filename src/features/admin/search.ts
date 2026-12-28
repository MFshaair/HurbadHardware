import type { OrderStatus, ProductStatus } from '@prisma/client';
import { db } from '@/lib/db';

export interface GlobalSearchDTO {
  orders: {
    id: string;
    orderNumber: string;
    contactName: string;
    contactPhone: string;
    status: OrderStatus;
  }[];
  products: { id: string; name: string; sku: string; status: ProductStatus }[];
  customers: { id: string; name: string | null; phone: string | null; email: string | null }[];
}

export async function globalSearch(q: string): Promise<GlobalSearchDTO> {
  const digits = q.replace(/\D/g, '');
  const phoneLike = digits.length >= 6 ? digits : null;
  const [orders, products, customers] = await Promise.all([
    db.order.findMany({
      where: {
        OR: [
          { orderNumber: { contains: q.toUpperCase() } },
          ...(phoneLike ? [{ contactPhone: { contains: phoneLike } }] : []),
        ],
      },
      select: { id: true, orderNumber: true, contactName: true, contactPhone: true, status: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    db.product.findMany({
      where: {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { sku: { contains: q, mode: 'insensitive' } },
          { variants: { some: { sku: { contains: q, mode: 'insensitive' } } } },
        ],
      },
      select: { id: true, name: true, sku: true, status: true },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    }),
    db.user.findMany({
      where: {
        role: 'CUSTOMER',
        deletedAt: null,
        OR: [
          { email: { contains: q.toLowerCase() } },
          ...(phoneLike ? [{ phone: { contains: phoneLike } }] : []),
          { name: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { id: true, name: true, phone: true, email: true },
      take: 5,
    }),
  ]);
  return { orders, products, customers };
}
