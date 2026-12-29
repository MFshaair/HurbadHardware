'use server';

import type { RefundStatus, Role } from '@prisma/client';
import { createAction } from '@/lib/action';
import { AppError } from '@/lib/errors';
import { serializeForAudit, statusChange } from '@/features/admin/audit';
import { captureCodPayment, markRefundManual, requestRefund } from '@/features/payments/service';
import { db } from '@/lib/db';
import {
  addInternalNoteSchema,
  addShipmentEventSchema,
  addShipmentSchema,
  adminTransitionOrderSchema,
  captureCodSchema,
  markRefundManualSchema,
  requestRefundSchema,
  setSerialsSchema,
} from './schemas';
import { addInternalNote, addShipment, addShipmentEvent, setSerials, transition } from './service';

function staffActor(userId: string | null, role: Role | null): { kind: 'staff'; userId: string; role: Role } {
  if (!userId || !role) throw new AppError('UNAUTHENTICATED', 'Sign in required', undefined, 401);
  return { kind: 'staff', userId, role };
}

export const adminTransitionOrder = createAction({
  schema: adminTransitionOrderSchema,
  auth: 'staff',
  audit: { entityType: 'Order', action: 'STATUS_CHANGE', entityId: (input) => input.orderId },
  handler: async (input, ctx) => {
    const before = await db.order.findUnique({ where: { id: input.orderId }, select: { status: true } });
    if (!before) throw new AppError('ORDER_NOT_FOUND', 'Order not found', undefined, 404);
    await transition({
      orderId: input.orderId,
      to: input.to,
      actor: staffActor(ctx.userId, ctx.role),
      note: input.note,
    });
    ctx.audit.setBefore({ status: before.status });
    ctx.audit.setAfter(statusChange(before.status, input.to, input.note ?? null));
    return { status: input.to };
  },
});

export const adminAddShipment = createAction({
  schema: addShipmentSchema,
  auth: 'staff',
  audit: {
    entityType: 'Shipment',
    action: 'CREATE',
    entityId: (_input, out: { id: string; carrierName: string; trackingNumber: string | null }) => out.id,
  },
  handler: async (input, ctx) => {
    const shipment = await addShipment(input, ctx.userId ?? '');
    ctx.audit.setAfter(serializeForAudit({ ...shipment }));
    return { id: shipment.id, carrierName: shipment.carrierName, trackingNumber: shipment.trackingNumber };
  },
});

export const adminAddShipmentEvent = createAction({
  schema: addShipmentEventSchema,
  auth: 'staff',
  audit: { entityType: 'Shipment', action: 'UPDATE', entityId: (input) => input.shipmentId },
  handler: async (input, ctx) => {
    const { event, orderTransitionedTo } = await addShipmentEvent(input, staffActor(ctx.userId, ctx.role));
    ctx.audit.setAfter(serializeForAudit({ ...event, orderTransitionedTo }));
    return { id: event.id, orderTransitionedTo };
  },
});

export const adminSetSerials = createAction({
  schema: setSerialsSchema,
  auth: 'staff',
  audit: { entityType: 'OrderItem', action: 'UPDATE', entityId: (input) => input.orderItemId },
  handler: async (input, ctx) => {
    const before = await db.orderItem.findUnique({
      where: { id: input.orderItemId },
      select: { serialNumbers: true },
    });
    ctx.audit.setBefore({ serialNumbers: before?.serialNumbers ?? [] });
    const item = await setSerials(input);
    ctx.audit.setAfter({ serialNumbers: item.serialNumbers });
    return { serialNumbers: item.serialNumbers };
  },
});

export const adminAddInternalNote = createAction({
  schema: addInternalNoteSchema,
  auth: 'staff',
  audit: { entityType: 'Order', action: 'UPDATE', entityId: (input) => input.orderId },
  handler: async (input, ctx) => {
    const { internalNotes } = await addInternalNote(input.orderId, input.note, ctx.userId ?? '');
    ctx.audit.setAfter({ note: input.note });
    return { internalNotes };
  },
});

export const adminCaptureCod = createAction({
  schema: captureCodSchema,
  auth: 'staff',
  audit: { entityType: 'Payment', action: 'STATUS_CHANGE', entityId: (input) => input.orderId },
  handler: async (input, ctx) => {
    const payment = await captureCodPayment({ orderId: input.orderId, actorId: ctx.userId ?? '' });
    ctx.audit.setAfter(statusChange('PENDING', 'SUCCEEDED', 'COD captured by staff'));
    return { paymentId: payment.id, status: payment.status };
  },
});

export const adminRequestRefund = createAction({
  schema: requestRefundSchema,
  auth: 'manager',
  audit: {
    entityType: 'Refund',
    action: 'CREATE',
    entityId: (_input, out: { id: string; status: RefundStatus; amountUsdCents: number }) => out.id,
  },
  handler: async (input, ctx) => {
    const refund = await requestRefund({ ...input, actorId: ctx.userId ?? '' });
    ctx.audit.setAfter(serializeForAudit({ ...refund }));
    return { id: refund.id, status: refund.status, amountUsdCents: refund.amountUsdCents };
  },
});

export const adminMarkRefundManual = createAction({
  schema: markRefundManualSchema,
  auth: 'manager',
  audit: { entityType: 'Refund', action: 'UPDATE', entityId: (input) => input.refundId },
  handler: async (input, ctx) => {
    const before = await db.refund.findUnique({ where: { id: input.refundId } });
    if (before) ctx.audit.setBefore(serializeForAudit({ ...before }));
    const refund = await markRefundManual({ ...input, actorId: ctx.userId ?? '' });
    ctx.audit.setAfter(serializeForAudit({ ...refund }));
    return { id: refund.id, status: refund.status };
  },
});
