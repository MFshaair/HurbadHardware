'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { applyProviderResult } from '@/features/payments';
import { assertFakeMode } from '../guard';

function stringField(formData: FormData, key: string, fallback: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : fallback;
}

async function settle(formData: FormData, status: 'SUCCEEDED' | 'FAILED'): Promise<never> {
  assertFakeMode();
  const paymentId = stringField(formData, 'paymentId', '');
  const returnUrl = stringField(formData, 'returnUrl', '/');
  const payment = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  await applyProviderResult(
    paymentId,
    {
      status,
      amountMinor: status === 'SUCCEEDED' ? payment.amountMinor : undefined,
      currency: status === 'SUCCEEDED' ? payment.currency : undefined,
      providerRef: `fake_${paymentId}`,
      receiptNumber: status === 'SUCCEEDED' ? `FAKE-${paymentId.slice(-6).toUpperCase()}` : undefined,
      failureCode: status === 'FAILED' ? 'FAKE_DECLINED' : undefined,
      failureMessage: status === 'FAILED' ? 'Declined on the fake hosted checkout' : undefined,
    },
    'webhook',
  );
  redirect(returnUrl);
}

export async function fakePay(formData: FormData): Promise<void> {
  await settle(formData, 'SUCCEEDED');
}
export async function fakeFail(formData: FormData): Promise<void> {
  await settle(formData, 'FAILED');
}
