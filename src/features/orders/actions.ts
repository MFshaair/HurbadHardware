'use server';

import { createAction } from '@/lib/action';
import { AppError } from '@/lib/errors';
import { toOrderDetailDTO } from './dto';
import type { OrderDetailDTO } from './dto';
import { cancelMyOrderSchema, getOrderSchema } from './schemas';
import { assertOrderAccess, cancelOrder, getOrderByNumber, isOrderOwner } from './service';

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
