import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { TEMPLATES } from '@/features/notifications/templates';

export async function getSetting<T = string>(key: string, fallback: T): Promise<T> {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? fallback;
}

export async function setSettings(values: Record<string, unknown>): Promise<void> {
  await db.$transaction(
    Object.entries(values).map(([key, value]) =>
      db.setting.upsert({
        where: { key },
        create: { key, value: value as never },
        update: { value: value as never },
      }),
    ),
  );
}

export async function loadAdminSettings() {
  const [settings, rates, zones, warehouses, methods, staff] = await Promise.all([
    db.setting.findMany(),
    db.exchangeRate.findMany({ orderBy: { currency: 'asc' } }),
    db.deliveryZone.findMany({ orderBy: [{ country: 'asc' }, { city: 'asc' }] }),
    db.warehouse.findMany({ orderBy: { code: 'asc' } }),
    db.paymentMethodConfig.findMany({ orderBy: { position: 'asc' } }),
    db.user.findMany({
      where: { role: { in: ['STAFF', 'MANAGER', 'ADMIN'] } },
      orderBy: { email: 'asc' },
      select: { id: true, name: true, email: true, role: true, lastLoginAt: true, emailVerified: true },
    }),
  ]);
  const byKey = new Map(settings.map((s) => [s.key, s.value]));

  const templates = Object.entries(TEMPLATES).map(([key, def]) => ({
    key,
    whatsappEnvVar: def.whatsapp?.contentSidEnv ?? null,
    whatsappConfigured: def.whatsapp ? Boolean(process.env[def.whatsapp.contentSidEnv]) : null,
    hasEmail: Boolean(def.email),
  }));

  return {
    store: {
      name: (byKey.get('store.name') as string | undefined) ?? 'Hurbad Hardware',
      supportWhatsapp:
        (byKey.get('store.supportWhatsapp') as string | undefined) ?? env.SUPPORT_WHATSAPP_E164,
      supportEmail: (byKey.get('store.supportEmail') as string | undefined) ?? env.SUPPORT_EMAIL,
      announcementEn: (byKey.get('store.announcement.en') as string | undefined) ?? null,
      announcementSo: (byKey.get('store.announcement.so') as string | undefined) ?? null,
    },
    rates: rates.map((r) => ({
      currency: r.currency,
      rate: r.rate.toString(),
      source: r.source,
      isOverridden: r.isOverridden,
      fetchedAt: r.fetchedAt.toISOString(),
    })),
    zones,
    warehouses,
    paymentMethods: methods,
    staff: staff.map((s) => ({
      ...s,
      lastLoginAt: s.lastLoginAt?.toISOString() ?? null,
      invitePending: s.emailVerified === null,
    })),
    templates,
  };
}

export type AdminSettingsDTO = Awaited<ReturnType<typeof loadAdminSettings>>;
