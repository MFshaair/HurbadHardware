import type { Address, CountryCode, CurrencyCode, Locale, NotificationChannel, User } from '@prisma/client';
import type { AddressDTO } from '@/features/checkout';

export interface UserDTO {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  locale: Locale;
  currency: CurrencyCode;
  country: CountryCode;
  preferredChannel: NotificationChannel;
  whatsappOptIn: boolean;
  smsOptIn: boolean;
  emailOptIn: boolean;
  deletionRequestedAt: string | null;
}

export function toUserDTO(u: User): UserDTO {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    locale: u.locale,
    currency: u.currency,
    country: u.country,
    preferredChannel: u.preferredChannel,
    whatsappOptIn: u.whatsappOptIn,
    smsOptIn: u.smsOptIn,
    emailOptIn: u.emailOptIn,
    deletionRequestedAt: u.deletionRequestedAt?.toISOString() ?? null,
  };
}

// Deliberately not imported from checkout/service.ts's own private `toAddressDTO`: that's an
// unexported helper in the sibling's actively-developed Phase 3 file, and this mapping is a
// trivial 1:1 field copy, so duplicating it here avoids touching their file for an export change.
export function toAddressDTO(a: Address): AddressDTO {
  return {
    id: a.id,
    label: a.label,
    fullName: a.fullName,
    phone: a.phone,
    country: a.country,
    city: a.city,
    district: a.district,
    street: a.street,
    landmark: a.landmark,
    directions: a.directions,
    isDefault: a.isDefault,
  };
}
