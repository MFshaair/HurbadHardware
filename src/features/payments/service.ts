import type { CurrencyCode, Locale, PaymentMethod, PaymentStatus } from '@prisma/client';
import { db, type Tx } from '@/lib/db';
import { appUrl } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { extendReservations, getReservationMinutes, reReserveExpired } from '@/features/inventory';
import { assertOrderAccess, transition, type OrderAccessContext } from '@/features/orders';
import { assertMethodAvailable } from './availability';
import { assertPayerPhoneForMethod, maskPhone } from './phone-rules';
import { getProviderForMethod, providerNameForMethod } from './registry';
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
