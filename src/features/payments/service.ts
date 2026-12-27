import { Prisma } from '@prisma/client';
import type {
  CurrencyCode,
  Locale,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentProviderName,
  PaymentStatus,
  Refund,
} from '@prisma/client';
import { db, type Tx } from '@/lib/db';
import { appUrl } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { convertUsdCents } from '@/lib/money';
import { kv } from '@/lib/redis';
import { extendReservations, getReservationMinutes, reReserveExpired } from '@/features/inventory';
import { assertOrderAccess, isOrderOwner, transition, type OrderAccessContext } from '@/features/orders';
import { assertMethodAvailable } from './availability';
import { assertPayerPhoneForMethod, maskPhone } from './phone-rules';
import { getProvider, getProviderForMethod, providerNameForMethod } from './registry';
import { OPEN_PAYMENT_STATUSES, isTerminalPaymentStatus } from './state-machine';
import type { InitiatePaymentInput } from './ports';

export interface StartPaymentResult {
  paymentId: string;
  kind: 'push' | 'redirect' | 'immediate';
  checkoutUrl?: string;
  expiresAt?: string;
  orderNumber: string;
  status?: PaymentStatus;
}

export interface ProviderResult {
  status: 'SUCCEEDED' | 'FAILED' | 'PENDING' | 'CANCELLED' | 'EXPIRED';
  amountMinor?: number;
  currency?: CurrencyCode;
  providerRef?: string;
  receiptNumber?: string;
  failureCode?: string;
  failureMessage?: string;
}

const PAYABLE_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_FAILED'] as const;

/** 05 §6 startPayment, steps 1–7 in order. */
export async function startPayment(input: {
  orderId: string;
  method: PaymentMethod;
  payerPhone?: string;
  locale: Locale;
  access: OrderAccessContext;
}): Promise<StartPaymentResult> {
  const now = new Date();

  // 1. Load and authorise.
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    include: { payments: true, deliveryZone: { select: { codEnabled: true } } },
  });
  if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId }, 404);
  assertOrderAccess(order, input.access);
  if (!(PAYABLE_STATUSES as readonly string[]).includes(order.status)) {
    throw new AppError(
      'ORDER_INVALID_TRANSITION',
      'This order can no longer be paid',
      { status: order.status },
      409,
    );
  }

  // 2. Availability and payer phone.
  const methodDto = await assertMethodAvailable({
    method: input.method,
    country: order.country,
    displayCurrency: order.currency,
    totalUsdCents: order.totalUsdCents,
    fulfilmentType: order.fulfilmentType,
    codEnabled: order.deliveryZone?.codEnabled ?? false,
    locale: input.locale,
  });
  if (methodDto.chargeCurrency !== order.currency) {
    throw new AppError(
      'PAYMENT_METHOD_UNAVAILABLE',
      'Method cannot charge this order currency',
      { method: input.method, orderCurrency: order.currency, chargeCurrency: methodDto.chargeCurrency },
      409,
    );
  }
  const payerPhone = assertPayerPhoneForMethod(input.method, input.payerPhone);

  // 3. One open payment per order (03 §1 partial unique index); expire a stale one first.
  const open = order.payments.find((p) => OPEN_PAYMENT_STATUSES.includes(p.status));
  if (open) {
    if (open.expiresAt !== null && open.expiresAt.getTime() <= now.getTime()) {
      await applyProviderResult(
        open.id,
        { status: 'EXPIRED', failureCode: 'EXPIRED', failureMessage: 'Payment window elapsed' },
        'query',
      );
    } else {
      throw new AppError(
        'PAYMENT_OPEN_EXISTS',
        'A payment is already in progress for this order',
        { paymentId: open.id },
        409,
      );
    }
  }

  // 4. Extend (or re-create) the stock hold for the payment window.
  const minutes = await getReservationMinutes();
  await db.$transaction(async (tx: Tx) => {
    await reReserveExpired(tx, { id: order.id, warehouseId: order.warehouseId }, minutes, now);
    await extendReservations(tx, order.id, minutes, now);
  });

  // 5. Create the Payment row before calling out, so the provider gets a stable idempotency key.
  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      method: input.method,
      provider: providerNameForMethod(input.method),
      status: 'INITIATED',
      amountMinor: order.totalMinor,
      amountUsdCents: order.totalUsdCents,
      currency: order.currency,
      payerPhone: payerPhone === '' ? null : payerPhone,
      attempts: order.payments.length + 1,
    },
  });
  await db.payment.update({ where: { id: payment.id }, data: { providerRequestId: payment.id } });

  // 6. Call the provider.
  const providerInput: InitiatePaymentInput = {
    paymentId: payment.id,
    orderNumber: order.orderNumber,
    amountMinor: order.totalMinor,
    currency: order.currency,
    payerPhone: payerPhone === '' ? undefined : payerPhone,
    customer: { name: order.contactName, email: order.contactEmail ?? undefined, phone: order.contactPhone },
    locale: input.locale,
    returnUrl: `${appUrl()}/${input.locale}/checkout/pay/${order.id}?ret=1`,
    description: `Hurbad Hardware order ${order.orderNumber}`,
  };

  let result;
  try {
    result = await getProviderForMethod(input.method).initiate(providerInput, input.method);
  } catch (e) {
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: 'FAILED',
        failureCode: e instanceof AppError ? e.code : 'INTERNAL',
        failureMessage: e instanceof Error ? e.message.slice(0, 500) : 'unknown',
      },
    });
    await transition({
      orderId: order.id,
      to: 'PAYMENT_FAILED',
      actor: { kind: 'system' },
      note: 'initiate failed',
    });
    throw e;
  }

  logger.info('payment initiated', {
    paymentId: payment.id,
    method: input.method,
    kind: result.kind,
    payer: payerPhone === '' ? null : maskPhone(payerPhone),
  });

  // 7. Persist the provider outcome and shape the result.
  if (result.kind === 'immediate') {
    await db.payment.update({
      where: { id: payment.id },
      data: { providerRef: result.providerRef, rawInitResponse: result },
    });
    if (result.status === 'SUCCEEDED') {
      await applyProviderResult(
        payment.id,
        {
          status: 'SUCCEEDED',
          amountMinor: order.totalMinor,
          currency: order.currency,
          providerRef: result.providerRef,
        },
        'initiate',
      );
    } else {
      // COD: the payment stays PENDING and the order is confirmed straight away (05 §5.5).
      await db.payment.update({ where: { id: payment.id }, data: { status: 'PENDING' } });
      await transition({
        orderId: order.id,
        to: 'CONFIRMED',
        actor: { kind: 'system' },
        note: 'COD accepted',
      });
    }
    const fresh = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    return { paymentId: payment.id, kind: 'immediate', orderNumber: order.orderNumber, status: fresh.status };
  }

  const expiresAt = new Date(now.getTime() + result.expiresInSeconds * 1000);
  await db.payment.update({
    where: { id: payment.id },
    data: {
      status: 'PENDING',
      providerRef: result.providerRef,
      expiresAt,
      checkoutUrl: result.kind === 'redirect' ? result.checkoutUrl : null,
      rawInitResponse: result,
    },
  });
  return {
    paymentId: payment.id,
    kind: result.kind,
    orderNumber: order.orderNumber,
    status: 'PENDING',
    expiresAt: expiresAt.toISOString(),
    ...(result.kind === 'redirect' ? { checkoutUrl: result.checkoutUrl } : {}),
  };
}

/**
 * 05 §6 applyProviderResult. Idempotent: a terminal payment is never touched again.
 * Amount/currency mismatch fails the payment and never confirms the order (ADR-010, 11 §5).
 */
export async function applyProviderResult(
  paymentId: string,
  result: ProviderResult,
  source: 'webhook' | 'query' | 'initiate',
): Promise<void> {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: { order: { select: { id: true, status: true } } },
  });
  if (!payment) throw new AppError('PAYMENT_NOT_FOUND', 'Payment not found', { paymentId }, 404);
  if (isTerminalPaymentStatus(payment.status)) {
    logger.info('provider result ignored: payment already terminal', {
      paymentId,
      source,
      status: payment.status,
    });
    return;
  }

  if (result.status === 'PENDING') {
    if (result.providerRef && result.providerRef !== payment.providerRef) {
      await db.payment.update({ where: { id: paymentId }, data: { providerRef: result.providerRef } });
    }
    return;
  }

  if (result.status === 'SUCCEEDED') {
    const amountOk = result.amountMinor === undefined || result.amountMinor === payment.amountMinor;
    const currencyOk = result.currency === undefined || result.currency === payment.currency;
    if (!amountOk || !currencyOk) {
      logger.error('AMOUNT_MISMATCH on provider result', {
        paymentId,
        expected: { amountMinor: payment.amountMinor, currency: payment.currency },
        got: { amountMinor: result.amountMinor, currency: result.currency },
      });
      await db.payment.update({
        where: { id: paymentId },
        data: {
          status: 'FAILED',
          failureCode: 'AMOUNT_MISMATCH',
          failureMessage: `expected ${payment.amountMinor} ${payment.currency}, got ${result.amountMinor} ${result.currency}`,
          providerRef: result.providerRef ?? payment.providerRef,
        },
      });
      await transition({
        orderId: payment.orderId,
        to: 'PAYMENT_FAILED',
        actor: { kind: 'system' },
        note: 'AMOUNT_MISMATCH',
      });
      return;
    }
    await db.payment.update({
      where: { id: paymentId },
      data: {
        status: 'SUCCEEDED',
        succeededAt: new Date(),
        providerRef: result.providerRef ?? payment.providerRef,
        receiptNumber: result.receiptNumber ?? payment.receiptNumber,
      },
    });
    await transition({
      orderId: payment.orderId,
      to: 'CONFIRMED',
      actor: { kind: 'system' },
      note: `payment ${source}`,
    });
    return;
  }

  // FAILED | CANCELLED | EXPIRED
  await db.payment.update({
    where: { id: paymentId },
    data: {
      status: result.status,
      providerRef: result.providerRef ?? payment.providerRef,
      failureCode: result.failureCode ?? null,
      failureMessage: result.failureMessage?.slice(0, 500) ?? null,
    },
  });
  if (payment.order.status === 'PENDING_PAYMENT') {
    await transition({
      orderId: payment.orderId,
      to: 'PAYMENT_FAILED',
      actor: { kind: 'system' },
      note: `payment ${result.status} (${source})`,
    });
  }
}

const POLL_WINDOW_SECONDS = 3;
const pollKey = (paymentId: string) => `paypoll:${paymentId}`;

/** 05 §6 — client-driven poll, throttled to one provider query every 3 s per payment. */
export async function pollPaymentStatus(
  paymentId: string,
  access: OrderAccessContext,
): Promise<{ status: PaymentStatus; orderNumber: string; orderStatus: OrderStatus }> {
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: {
      order: { select: { id: true, orderNumber: true, status: true, userId: true, guestToken: true } },
    },
  });
  if (!payment) throw new AppError('PAYMENT_NOT_FOUND', 'Payment not found', { paymentId }, 404);
  assertOrderAccess(payment.order, access);

  if (!isTerminalPaymentStatus(payment.status)) {
    const fresh = await kv.setIfAbsent(pollKey(paymentId), '1', POLL_WINDOW_SECONDS);
    if (fresh) {
      const provider = getProvider(payment.provider);
      const status = await provider.queryStatus({
        id: payment.id,
        providerRef: payment.providerRef,
        providerRequestId: payment.providerRequestId,
      });
      if (status.status !== 'UNKNOWN') {
        await applyProviderResult(
          paymentId,
          {
            status: status.status,
            amountMinor: status.amountMinor,
            currency: status.currency,
            providerRef: status.providerRef,
          },
          'query',
        );
      }
    }
  }

  const after = await db.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { order: { select: { orderNumber: true, status: true } } },
  });
  return { status: after.status, orderNumber: after.order.orderNumber, orderStatus: after.order.status };
}

/**
 * 05 §6 reconcilePending — Inngest cron `payments/reconcile` (registered in Phase 4).
 * PENDING payments older than 5 minutes: ask the provider; if it still says UNKNOWN and the
 * payment window has closed, expire it.
 */
export async function reconcilePending(now = new Date()): Promise<{ checked: number; converged: number }> {
  const cutoff = new Date(now.getTime() - 5 * 60_000);
  const pending = await db.payment.findMany({
    where: { status: { in: ['INITIATED', 'PENDING'] }, createdAt: { lt: cutoff } },
    take: 200,
  });
  let converged = 0;
  for (const payment of pending) {
    try {
      const status = await getProvider(payment.provider).queryStatus({
        id: payment.id,
        providerRef: payment.providerRef,
        providerRequestId: payment.providerRequestId,
      });
      if (status.status === 'UNKNOWN' || status.status === 'PENDING') {
        if (payment.expiresAt !== null && payment.expiresAt.getTime() < now.getTime()) {
          await applyProviderResult(
            payment.id,
            { status: 'EXPIRED', failureCode: 'EXPIRED', failureMessage: 'No provider result before expiry' },
            'query',
          );
          converged += 1;
        }
        continue;
      }
      await applyProviderResult(
        payment.id,
        {
          status: status.status,
          amountMinor: status.amountMinor,
          currency: status.currency,
          providerRef: status.providerRef,
        },
        'query',
      );
      converged += 1;
    } catch (e) {
      logger.error('reconcile failed for payment', { paymentId: payment.id, err: e });
    }
  }
  return { checked: pending.length, converged };
}

/** 05 §5.5 — staff capture at delivery/collection; also called by `transition()` on DELIVERED. */
export async function captureCodPayment(input: { orderId: string; actorId: string }): Promise<Payment> {
  const payment = await db.payment.findFirst({
    where: { orderId: input.orderId, method: 'COD', status: { in: ['INITIATED', 'PENDING'] } },
  });
  if (!payment)
    throw new AppError(
      'PAYMENT_NOT_FOUND',
      'No open cash-on-delivery payment for this order',
      { orderId: input.orderId },
      404,
    );
  const now = new Date();
  const updated = await db.payment.update({
    where: { id: payment.id },
    data: {
      status: 'SUCCEEDED',
      succeededAt: now,
      receiptNumber: `COD-${payment.id.slice(-6).toUpperCase()}`,
    },
  });
  await db.order.update({ where: { id: input.orderId }, data: { paidAt: now } });
  logger.info('COD payment captured', {
    orderId: input.orderId,
    paymentId: payment.id,
    actorId: input.actorId,
  });
  return updated;
}

/** 05 §6 / 11 §5 handleWebhook. Never returns a non-2xx once the event row exists. */
export async function handleWebhook(providerName: PaymentProviderName, req: Request): Promise<Response> {
  const verification = await getProvider(providerName).verifyWebhook(req);
  if (!verification.ok || verification.providerEventId === '') {
    logger.warn('webhook rejected at verification', { provider: providerName, type: verification.type });
    return new Response(JSON.stringify({ ok: false }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Idempotency: PaymentEvent (provider, providerEventId) is unique (03 §1).
  let event;
  try {
    event = await db.paymentEvent.create({
      data: {
        provider: providerName,
        providerEventId: verification.providerEventId,
        type: verification.type,
        payload: verification.payload as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      logger.info('duplicate webhook ignored', {
        provider: providerName,
        providerEventId: verification.providerEventId,
      });
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw e;
  }

  try {
    const payment = verification.paymentId
      ? await db.payment.findUnique({ where: { id: verification.paymentId } })
      : verification.providerRef
        ? await db.payment.findFirst({
            where: { provider: providerName, providerRef: verification.providerRef },
          })
        : null;
    if (!payment)
      throw new AppError(
        'PAYMENT_NOT_FOUND',
        'No payment matches this webhook',
        { providerRef: verification.providerRef, paymentId: verification.paymentId },
        404,
      );

    await db.paymentEvent.update({ where: { id: event.id }, data: { paymentId: payment.id } });
    if (verification.status) {
      await applyProviderResult(
        payment.id,
        {
          status: verification.status,
          amountMinor: verification.amountMinor,
          currency: verification.currency,
          providerRef: verification.providerRef,
          receiptNumber: verification.receiptNumber,
          failureCode: verification.failureCode,
          failureMessage: verification.failureMessage,
        },
        'webhook',
      );
    }
    await db.paymentEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), error: null } });
  } catch (e) {
    const message =
      e instanceof AppError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : 'unknown error';
    logger.error('webhook processing failed', {
      provider: providerName,
      providerEventId: verification.providerEventId,
      err: e,
    });
    await db.paymentEvent.update({
      where: { id: event.id },
      data: { processedAt: new Date(), error: message.slice(0, 500) },
    });
  }

  // 11 §5: always 200 after the event is persisted; the reconciliation cron picks up anything left behind.
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

async function alreadyRefundedUsdCents(paymentId: string, excludeRefundId?: string): Promise<number> {
  const agg = await db.refund.aggregate({
    _sum: { amountUsdCents: true },
    where: {
      paymentId,
      status: { in: ['REQUESTED', 'PROCESSING', 'SUCCEEDED', 'MANUAL'] },
      ...(excludeRefundId ? { NOT: { id: excludeRefundId } } : {}),
    },
  });
  return agg._sum.amountUsdCents ?? 0;
}

/** Applies a completed refund to the payment and, when it is full, to the order. */
async function settleRefund(refund: Refund): Promise<void> {
  const payment = await db.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
  const refunded = await alreadyRefundedUsdCents(payment.id);
  const full = refunded >= payment.amountUsdCents;
  await db.payment.update({
    where: { id: payment.id },
    data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
  });
  if (full) {
    await transition({
      orderId: refund.orderId,
      to: 'REFUNDED',
      actor: { kind: 'system' },
      note: `refund ${refund.id}`,
    });
  }
}

/** 05 §6 requestRefund. Role is checked by the calling action (Phase 5); money rules live here. */
export async function requestRefund(input: {
  orderId: string;
  paymentId: string;
  amountUsdCents: number;
  reason: string;
  restock: boolean;
  actorId: string;
}): Promise<Refund> {
  if (input.amountUsdCents <= 0)
    throw new AppError(
      'VALIDATION_ERROR',
      'Refund amount must be positive',
      { amountUsdCents: input.amountUsdCents },
      400,
    );

  const payment = await db.payment.findUnique({ where: { id: input.paymentId }, include: { order: true } });
  if (payment?.orderId !== input.orderId)
    throw new AppError(
      'PAYMENT_NOT_FOUND',
      'Payment not found for this order',
      { paymentId: input.paymentId },
      404,
    );
  if (!['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
    throw new AppError(
      'REFUND_UNSUPPORTED',
      'Only a successful payment can be refunded',
      { status: payment.status },
      409,
    );
  }

  const previously = await alreadyRefundedUsdCents(payment.id);
  if (previously + input.amountUsdCents > payment.amountUsdCents) {
    throw new AppError(
      'REFUND_EXCEEDS_PAID',
      'Refund exceeds the amount paid',
      { paid: payment.amountUsdCents, alreadyRefunded: previously, requested: input.amountUsdCents },
      409,
    );
  }

  // 07 §3: refunds convert with the order's frozen rate, never a live one.
  const amountMinor =
    payment.currency === 'USD'
      ? input.amountUsdCents
      : convertUsdCents(input.amountUsdCents, payment.order.exchangeRate.toString(), payment.currency).amount;

  const refund = await db.refund.create({
    data: {
      orderId: input.orderId,
      paymentId: payment.id,
      amountMinor,
      currency: payment.currency,
      amountUsdCents: input.amountUsdCents,
      status: 'REQUESTED',
      reason: input.reason,
      restock: input.restock,
      requestedById: input.actorId,
    },
  });
  return executeRefund(refund.id);
}

export async function executeRefund(refundId: string): Promise<Refund> {
  const refund = await db.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: true } });
  if (refund.status !== 'REQUESTED' && refund.status !== 'PROCESSING') return refund;

  const provider = getProvider(refund.payment.provider);
  let result: Awaited<ReturnType<NonNullable<typeof provider.refund>>>;
  if (!provider.refund) {
    result = { status: 'UNSUPPORTED', message: `${refund.payment.provider} does not support refunds` };
  } else {
    await db.refund.update({ where: { id: refundId }, data: { status: 'PROCESSING' } });
    try {
      result = await provider.refund({
        paymentId: refund.paymentId,
        providerRef: refund.payment.providerRef ?? refund.paymentId,
        amountMinor: refund.amountMinor,
        currency: refund.currency,
        reason: refund.reason,
        refundId: refund.id,
      });
    } catch (e) {
      logger.error('provider refund call failed', { refundId, err: e });
      result = { status: 'FAILED', message: e instanceof Error ? e.message : 'unknown error' };
    }
  }

  const status =
    result.status === 'UNSUPPORTED' ? 'MANUAL' : result.status === 'PENDING' ? 'PROCESSING' : result.status;
  const updated = await db.refund.update({
    where: { id: refundId },
    data: { status, providerRef: result.providerRef ?? null },
  });
  if (status === 'SUCCEEDED') await settleRefund(updated);
  logger.info('refund executed', { refundId, status, provider: refund.payment.provider });
  return db.refund.findUniqueOrThrow({ where: { id: refundId } });
}

/** 05 §6 — an admin records the out-of-band reference and the refund completes. */
export async function markRefundManual(input: {
  refundId: string;
  manualReference: string;
  actorId: string;
}): Promise<Refund> {
  const refund = await db.refund.findUniqueOrThrow({ where: { id: input.refundId } });
  if (refund.status !== 'MANUAL')
    throw new AppError(
      'REFUND_UNSUPPORTED',
      'Only a MANUAL refund can be completed with a reference',
      { status: refund.status },
      409,
    );
  const updated = await db.refund.update({
    where: { id: input.refundId },
    data: { manualReference: input.manualReference, status: 'SUCCEEDED' },
  });
  await settleRefund(updated);
  logger.info('manual refund recorded', { refundId: input.refundId, actorId: input.actorId });
  return db.refund.findUniqueOrThrow({ where: { id: input.refundId } });
}

/** 05 §1 — PAYMENT_FAILED -> PENDING_PAYMENT is the customer's move; retry with a new method. */
export async function retryPaymentService(input: {
  orderId: string;
  paymentMethod: PaymentMethod;
  payerPhone?: string;
  locale: Locale;
  access: OrderAccessContext;
}): Promise<StartPaymentResult> {
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    select: { id: true, status: true, userId: true, guestToken: true },
  });
  if (!order) throw new AppError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId }, 404);
  assertOrderAccess(order, input.access);
  if (order.status === 'PAYMENT_FAILED') {
    await transition({
      orderId: order.id,
      to: 'PENDING_PAYMENT',
      actor: { kind: 'customer', isOwner: isOrderOwner(order, input.access) },
      note: 'customer retry',
    });
  }
  return startPayment({
    orderId: order.id,
    method: input.paymentMethod,
    payerPhone: input.payerPhone,
    locale: input.locale,
    access: input.access,
  });
}
