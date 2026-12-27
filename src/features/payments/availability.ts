import type {
  CountryCode,
  CurrencyCode,
  FulfilmentType,
  Locale,
  PaymentMethod,
  PaymentMethodConfig,
  PaymentProviderName,
} from '@prisma/client';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requiresPayerPhone } from './phone-rules';

export interface PaymentMethodDTO {
  method: PaymentMethod;
  provider: PaymentProviderName;
  displayName: string;
  instructions: string | null;
  chargeCurrency: CurrencyCode;
  requiresPayerPhone: boolean;
  position: number;
}

export interface AvailabilityInput {
  country: CountryCode;
  displayCurrency: CurrencyCode;
  totalUsdCents: number;
  fulfilmentType: FulfilmentType;
  /** DeliveryZone.codEnabled for the chosen zone; irrelevant for PICKUP. */
  codEnabled: boolean;
  locale: Locale;
}

/**
 * 05 §2: `chargeCurrency = method === CARD ? (currencies.includes(displayCurrency) ? displayCurrency : 'USD') : currencies[0]`.
 */
export function resolveChargeCurrency(
  config: { method: PaymentMethod; currencies: CurrencyCode[] },
  displayCurrency: CurrencyCode,
): CurrencyCode {
  if (config.method === 'CARD') return config.currencies.includes(displayCurrency) ? displayCurrency : 'USD';
  return config.currencies[0] ?? 'USD';
}

export function isMethodAvailable(input: {
  config: PaymentMethodConfig;
  country: CountryCode;
  chargeCurrency: CurrencyCode;
  totalUsdCents: number;
  fulfilmentType: FulfilmentType;
  codEnabled: boolean;
}): boolean {
  const { config } = input;
  if (!config.enabled) return false;
  if (!config.countries.includes(input.country)) return false;
  if (!config.currencies.includes(input.chargeCurrency)) return false;
  if (config.method === 'COD' && !input.codEnabled && input.fulfilmentType !== 'PICKUP') return false;
  if (config.minUsdCents !== null && input.totalUsdCents < config.minUsdCents) return false;
  if (config.maxUsdCents !== null && input.totalUsdCents > config.maxUsdCents) return false;
  return true;
}

export async function listAvailablePaymentMethods(input: AvailabilityInput): Promise<PaymentMethodDTO[]> {
  const configs = await db.paymentMethodConfig.findMany({ orderBy: { position: 'asc' } });
  const out: PaymentMethodDTO[] = [];
  for (const config of configs) {
    const chargeCurrency = resolveChargeCurrency(config, input.displayCurrency);
    if (
      !isMethodAvailable({
        config,
        chargeCurrency,
        country: input.country,
        totalUsdCents: input.totalUsdCents,
        fulfilmentType: input.fulfilmentType,
        codEnabled: input.codEnabled,
      })
    )
      continue;
    out.push({
      method: config.method,
      provider: config.provider,
      displayName: input.locale === 'so' ? config.displayNameSo : config.displayNameEn,
      instructions: (input.locale === 'so' ? config.instructionsSo : config.instructionsEn) ?? null,
      chargeCurrency,
      requiresPayerPhone: requiresPayerPhone(config.method),
      position: config.position,
    });
  }
  return out;
}

export async function assertMethodAvailable(
  input: AvailabilityInput & { method: PaymentMethod },
): Promise<PaymentMethodDTO> {
  const found = (await listAvailablePaymentMethods(input)).find((m) => m.method === input.method);
  if (!found) {
    throw new AppError(
      'PAYMENT_METHOD_UNAVAILABLE',
      'Payment method is not available for this order',
      { method: input.method, country: input.country },
      409,
    );
  }
  return found;
}
