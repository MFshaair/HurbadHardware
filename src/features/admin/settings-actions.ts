'use server';

import { Prisma } from '@prisma/client';
import { revalidateTag } from 'next/cache';
import { createAction } from '@/lib/action';
import { AppError } from '@/lib/errors';
import { db } from '@/lib/db';
import { inngest } from '@/lib/inngest/client';
import { signIn } from '@/lib/auth';
import { serializeForAudit, statusChange } from '@/features/admin/audit';
import { getSetting, setSettings } from './settings-queries';
import {
  refreshRatesNowSchema,
  setUserRoleSchema,
  storeSettingsSchema,
  updateExchangeRateSchema,
  updatePaymentMethodConfigSchema,
  upsertDeliveryZoneSchema,
  upsertStaffUserSchema,
  upsertWarehouseSchema,
} from './settings-schemas';

export const adminUpdateStoreSettings = createAction({
  schema: storeSettingsSchema,
  auth: 'admin',
  audit: { entityType: 'Setting', action: 'UPDATE', entityId: () => 'store' },
  handler: async (input, ctx) => {
    ctx.audit.setBefore({
      name: await getSetting('store.name', null),
      supportWhatsapp: await getSetting('store.supportWhatsapp', null),
      supportEmail: await getSetting('store.supportEmail', null),
      announcementEn: await getSetting('store.announcement.en', null),
      announcementSo: await getSetting('store.announcement.so', null),
    });
    await setSettings({
      'store.name': input.name,
      'store.supportWhatsapp': input.supportWhatsapp,
      'store.supportEmail': input.supportEmail,
      'store.announcement.en': input.announcementEn,
      'store.announcement.so': input.announcementSo,
    });
    ctx.audit.setAfter(input);
    revalidateTag('catalog');
    return { ok: true as const };
  },
});

export const adminUpdateExchangeRate = createAction({
  schema: updateExchangeRateSchema,
  auth: 'admin',
  audit: { entityType: 'ExchangeRate', action: 'UPDATE', entityId: (input) => input.currency },
  handler: async (input, ctx) => {
    const before = await db.exchangeRate.findUnique({ where: { currency: input.currency } });
    if (before) ctx.audit.setBefore(serializeForAudit(before));
    const after = await db.exchangeRate.upsert({
      where: { currency: input.currency },
      create: {
        currency: input.currency,
        rate: new Prisma.Decimal(input.rate),
        source: input.override ? 'manual' : 'openexchangerates',
        isOverridden: input.override,
      },
      update: {
        rate: new Prisma.Decimal(input.rate),
        source: input.override ? 'manual' : 'openexchangerates',
        isOverridden: input.override,
        fetchedAt: new Date(),
      },
    });
    ctx.audit.setAfter(serializeForAudit(after));
    revalidateTag('catalog');
    return { currency: after.currency, rate: after.rate.toString(), isOverridden: after.isOverridden };
  },
});

export const adminRefreshRatesNow = createAction({
  schema: refreshRatesNowSchema,
  auth: 'admin',
  audit: { entityType: 'ExchangeRate', action: 'UPDATE', entityId: () => 'refresh-now' },
  handler: async (_input, ctx) => {
    await inngest.send({
      name: 'currency/refresh-requested',
      data: { requestedBy: ctx.userId ?? 'unknown' },
    });
    ctx.audit.setAfter({ requestedAt: new Date().toISOString(), requestedBy: ctx.userId });
    return { queued: true as const };
  },
});

export const adminUpsertDeliveryZone = createAction({
  schema: upsertDeliveryZoneSchema,
  auth: 'admin',
  audit: { entityType: 'DeliveryZone', action: 'UPDATE', entityId: (_i, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { id, ...data } = input;
    const before = id
      ? await db.deliveryZone.findUnique({ where: { id } })
      : await db.deliveryZone.findUnique({
          where: { country_city: { country: input.country, city: input.city } },
        });
    if (before) {
      ctx.audit.setBefore(serializeForAudit(before));
    } else {
      ctx.audit.setAction('CREATE');
    }
    const after = before
      ? await db.deliveryZone.update({ where: { id: before.id }, data })
      : await db.deliveryZone.create({ data });
    ctx.audit.setAfter(serializeForAudit(after));
    return { id: after.id };
  },
});

export const adminUpsertWarehouse = createAction({
  schema: upsertWarehouseSchema,
  auth: 'admin',
  audit: { entityType: 'Warehouse', action: 'UPDATE', entityId: (_i, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const { id, ...data } = input;
    const before = id
      ? await db.warehouse.findUnique({ where: { id } })
      : await db.warehouse.findUnique({ where: { code: input.code } });
    if (before) {
      ctx.audit.setBefore(serializeForAudit(before));
    } else {
      ctx.audit.setAction('CREATE');
    }
    const after = before
      ? await db.warehouse.update({ where: { id: before.id }, data })
      : await db.warehouse.create({ data });
    ctx.audit.setAfter(serializeForAudit(after));
    return { id: after.id };
  },
});

export const adminUpdatePaymentMethodConfig = createAction({
  schema: updatePaymentMethodConfigSchema,
  auth: 'admin',
  audit: { entityType: 'PaymentMethodConfig', action: 'UPDATE', entityId: (input) => input.method },
  handler: async (input, ctx) => {
    const before = await db.paymentMethodConfig.findUnique({ where: { method: input.method } });
    if (!before) throw new AppError('NOT_FOUND', 'Payment method is not seeded', undefined, 404);
    ctx.audit.setBefore(serializeForAudit(before));
    const { method, ...data } = input;
    const after = await db.paymentMethodConfig.update({ where: { method }, data });
    ctx.audit.setAfter(serializeForAudit(after));
    return { method: after.method, enabled: after.enabled };
  },
});

/** Invite: create (or promote) the account and send an Auth.js magic link (staff need amr email/oauth). */
export const adminUpsertStaffUser = createAction({
  schema: upsertStaffUserSchema,
  auth: 'admin',
  audit: { entityType: 'User', action: 'UPDATE', entityId: (_i, out: { id: string }) => out.id },
  handler: async (input, ctx) => {
    const before = await db.user.findUnique({
      where: { email: input.email },
      select: { id: true, role: true },
    });
    if (before) {
      ctx.audit.setBefore({ role: before.role });
    } else {
      ctx.audit.setAction('CREATE');
    }
    const user = before
      ? await db.user.update({
          where: { id: before.id },
          data: { role: input.role, sessionVersion: { increment: 1 } },
        })
      : await db.user.create({ data: { email: input.email, role: input.role } });
    ctx.audit.setAfter({ email: input.email, role: input.role });
    await signIn('resend', { email: input.email, redirect: false, redirectTo: '/admin' });
    return { id: user.id, invited: before === null };
  },
});

export const adminSetUserRole = createAction({
  schema: setUserRoleSchema,
  auth: 'admin',
  audit: { entityType: 'User', action: 'UPDATE', entityId: (input) => input.userId },
  handler: async (input, ctx) => {
    if (input.userId === ctx.userId)
      throw new AppError('SELF_ROLE_CHANGE', 'You cannot change your own role', undefined, 400);
    const before = await db.user.findUnique({ where: { id: input.userId }, select: { role: true } });
    if (!before) throw new AppError('NOT_FOUND', 'User not found', undefined, 404);
    if (before.role === 'ADMIN' && input.role !== 'ADMIN') {
      const admins = await db.user.count({ where: { role: 'ADMIN', deletedAt: null } });
      if (admins <= 1)
        throw new AppError('LAST_ADMIN', 'The last administrator cannot be demoted', undefined, 400);
    }
    await db.user.update({
      where: { id: input.userId },
      data: { role: input.role, sessionVersion: { increment: 1 } },
    });
    ctx.audit.setBefore({ role: before.role });
    ctx.audit.setAfter(statusChange(before.role, input.role, null));
    return { role: input.role };
  },
});
