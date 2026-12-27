import type { CountryCode, CurrencyCode, Locale, NotificationChannel, User } from '@prisma/client';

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
