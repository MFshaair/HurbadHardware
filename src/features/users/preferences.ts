import type { CountryCode, CurrencyCode, Locale } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';

export async function setUserCurrency(userId: string, currency: CurrencyCode): Promise<void> {
  try {
    await db.user.update({ where: { id: userId }, data: { currency } });
  } catch (error) {
    // A preference write must never fail the surrounding action.
    logger.warn('setUserCurrency failed', { userId, currency, error: String(error) });
  }
}

export async function setUserCountry(userId: string, country: CountryCode): Promise<void> {
  try {
    await db.user.update({ where: { id: userId }, data: { country } });
  } catch (error) {
    logger.warn('setUserCountry failed', { userId, country, error: String(error) });
  }
}

export async function getUserPreferences(
  userId: string,
): Promise<{ locale: Locale; currency: CurrencyCode; country: CountryCode } | null> {
  return db.user.findUnique({
    where: { id: userId },
    select: { locale: true, currency: true, country: true },
  });
}
