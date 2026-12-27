'use server';

import { createAction } from '@/lib/action';
import { AppError } from '@/lib/errors';
import { verifyHuman } from '@/lib/human';
import { normalisePhone } from '@/features/users/normalise';
import { toOrderDetailDTO } from './dto';
import type { OrderDetailDTO } from './dto';
import { cancelMyOrderSchema, getOrderSchema, listMyOrdersSchema, trackOrderPublicSchema } from './schemas';
import { assertOrderAccess, cancelOrder, getOrderByNumber, isOrderOwner } from './service';
import { getOrderTracking, listMyOrders as listMyOrdersQuery, type OrderTrackingDTO } from './queries';

export const getOrder = createAction({
  schema: getOrderSchema,
  auth: 'public',
  handler: async (input, ctx): Promise<OrderDetailDTO> => {
    const order = await getOrderByNumber(input.orderNumber);
    if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
    assertOrderAccess(order, { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken });
    return toOrderDetailDTO(order, { locale: ctx.locale });
  },
});

export const cancelMyOrder = createAction({
  schema: cancelMyOrderSchema,
  auth: 'public',
  handler: async (input, ctx): Promise<OrderDetailDTO> => {
    const order = await getOrderByNumber(input.orderNumber);
    if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
    const access = { userId: ctx.userId, role: ctx.role, cartToken: ctx.cartToken };
    assertOrderAccess(order, access);
    await cancelOrder({
      orderId: order.id,
      actor: { kind: 'customer', isOwner: isOrderOwner(order, access) },
      reason: input.reason,
    });
    const fresh = await getOrderByNumber(input.orderNumber);
    if (!fresh) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
    return toOrderDetailDTO(fresh, { locale: ctx.locale });
  },
});

export const listMyOrders = createAction({
  schema: listMyOrdersSchema,
  auth: 'user',
  handler: (input, ctx) => {
    // `auth: 'user'` guarantees ctx.userId; the assertion keeps strict mode honest.
    if (ctx.userId === null) throw new Error('unreachable: auth user');
    return listMyOrdersQuery(ctx.userId, input.page);
  },
});

export const trackOrderPublic = createAction({
  schema: trackOrderPublicSchema,
  auth: 'public',
  ratelimit: { key: 'track:ip', limit: 10, windowSeconds: 600, by: 'ip' },
  handler: async (input, ctx): Promise<OrderTrackingDTO> => {
    await verifyHuman(ctx);
    const phone = normalisePhone(input.phone, ctx.country);
    // Same error for "no such order" and "phone does not match": no enumeration oracle.
    const dto = await getOrderTracking(input.orderNumber, phone);
    if (!dto) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
    return dto;
  },
});
