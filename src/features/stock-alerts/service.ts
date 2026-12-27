import type { Locale } from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';

function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

function contactIdentity(
  userId: string | null,
  phone: string | undefined,
  email: string | undefined,
  variantId: string,
): { userId: string } | { phone: string } | { email: string } {
  if (userId !== null) return { userId };
  if (phone !== undefined) return { phone };
  if (email !== undefined) return { email };
  throw new AppError('VALIDATION_ERROR', 'A phone number or email address is required', { variantId });
}

export async function subscribeStockAlert(input: {
  variantId: string;
  userId: string | null;
  phone?: string;
  email?: string;
  locale: Locale;
}): Promise<{ created: boolean }> {
  const phone = trimmedOrUndefined(input.phone);
  const email = trimmedOrUndefined(input.email)?.toLowerCase();
  const identity = contactIdentity(input.userId, phone, email, input.variantId);

  const variant = await db.productVariant.findFirst({
    where: { id: input.variantId, product: { deletedAt: null } },
    select: { id: true },
  });
  if (!variant)
    throw new AppError('PRODUCT_UNAVAILABLE', 'Variant not found', { variantId: input.variantId }, 404);

  const existing = await db.stockAlert.findFirst({
    where: { variantId: input.variantId, notifiedAt: null, ...identity },
    select: { id: true },
  });
  if (existing) return { created: false };

  await db.stockAlert.create({
    data: {
      variantId: input.variantId,
      userId: input.userId,
      phone: phone ?? null,
      email: email ?? null,
      locale: input.locale,
    },
  });
  return { created: true };
}
