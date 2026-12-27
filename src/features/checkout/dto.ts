import type { CountryCode, CurrencyCode, FulfilmentType, PaymentMethod } from '@prisma/client';
import type { Money } from '@/lib/money';
import type { CartDTO } from '@/features/cart';
import type { PaymentMethodDTO } from '@/features/payments';

export interface ZoneDTO {
  id: string;
  city: string;
  name: string;
  feeUsdCents: number;
  freeShippingThresholdUsdCents: number | null;
  codEnabled: boolean;
  etaMinDays: number;
  etaMaxDays: number;
}

export interface PickupDTO {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string | null;
  hours: string | null;
}

export interface AddressDTO {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  country: CountryCode;
  city: string;
  district: string | null;
  street: string | null;
  landmark: string | null;
  directions: string | null;
  isDefault: boolean;
}

export interface AddressInput {
  fullName: string;
  phone: string;
  country: CountryCode;
  city: string;
  district: string | null;
  street: string | null;
  landmark: string | null;
  directions: string | null;
  saveToAddressBook?: boolean;
}

export interface CheckoutSessionDTO {
  step: 1 | 2 | 3 | 4;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  whatsappOptIn: boolean;
  fulfilmentType: FulfilmentType;
  address: AddressInput | null;
  pickupWarehouseId: string | null;
  deliveryZoneId: string | null;
  paymentMethod: PaymentMethod | null;
  loyaltyPointsToRedeem: number;
  notes: string | null;
  /** 05 §2 — the currency the customer will actually be charged in. */
  chargeCurrency: CurrencyCode;
  /** Total in the charge currency; null until a payment method is chosen. */
  chargeTotal: Money | null;
}

export interface CheckoutStateDTO {
  session: CheckoutSessionDTO;
  cart: CartDTO;
  addresses: AddressDTO[];
  zones: ZoneDTO[];
  pickupLocations: PickupDTO[];
  paymentMethods: PaymentMethodDTO[];
  loyalty: { balance: number; maxRedeemable: number };
}
