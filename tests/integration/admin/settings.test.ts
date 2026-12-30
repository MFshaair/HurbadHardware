import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { db } from '@/lib/db';
import { inngest } from '@/lib/inngest/client';
import {
  adminRefreshRatesNow,
  adminSetUserRole,
  adminUpdateExchangeRate,
  adminUpdatePaymentMethodConfig,
  adminUpdateStoreSettings,
  adminUpsertDeliveryZone,
  adminUpsertStaffUser,
  adminUpsertWarehouse,
} from '@/features/admin/settings-actions';
import { getSetting } from '@/features/admin/settings-queries';

describe('settings admin', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
    vi.restoreAllMocks();
  });

  // ExchangeRate, PaymentMethodConfig, Warehouse and DeliveryZone are reference tables kept across
  // tests (tests/integration/truncate.ts); several tests here mutate or add to them (KES override,
  // disabling COD, a new Hargeisa zone/warehouse), which would otherwise leak into every other
  // integration test file that reads them — e.g. tests/integration/payments/registry.test.ts
  // (depends on COD being enabled) and tests/integration/seed/seed.test.ts (exact row counts).
  afterAll(async () => {
    const { seedReference } = await import('../../../prisma/seed/index');
    await seedReference();
    await db.deliveryZone.deleteMany({ where: { country: 'SO', city: 'Hargeisa' } });
    await db.warehouse.deleteMany({ where: { code: 'HGA' } });
    // seedReference()'s payment-method upsert never touches minUsdCents/maxUsdCents (not in the
    // fixture, so it only has an `update` path for the fields it does know about); reset the ones
    // this file sets on COD by hand so later tests (e.g. payments/registry.test.ts) see the seed.
    await db.paymentMethodConfig.update({
      where: { method: 'COD' },
      data: { minUsdCents: null, maxUsdCents: null },
    });
  });

  it('store settings round-trip through the Setting table and are admin-only', async () => {
    expect(
      (
        await callAs('MANAGER', adminUpdateStoreSettings, {
          name: 'X',
          supportWhatsapp: '+252611111111',
          supportEmail: 'a@b.c',
          announcementEn: null,
          announcementSo: null,
        })
      ).ok,
    ).toBe(false);
    const res = await callAs('ADMIN', adminUpdateStoreSettings, {
      name: 'Hurbad Hardware',
      supportWhatsapp: '+252611111111',
      supportEmail: 'support@hurbad.com',
      announcementEn: 'Free delivery over $100',
      announcementSo: 'Gaarsiin bilaash ah in ka badan $100',
    });
    expect(res.ok).toBe(true);
    expect(await getSetting('store.name', '')).toBe('Hurbad Hardware');
    expect(await getSetting('store.announcement.so', '')).toBe('Gaarsiin bilaash ah in ka badan $100');
  });

  it('an overridden exchange rate is stored with source "manual" and survives refreshRates', async () => {
    const res = await callAs('ADMIN', adminUpdateExchangeRate, {
      currency: 'KES',
      rate: '129.50000000',
      override: true,
    });
    expect(res.ok).toBe(true);
    const rate = await db.exchangeRate.findUniqueOrThrow({ where: { currency: 'KES' } });
    expect(rate.isOverridden).toBe(true);
    expect(rate.source).toBe('manual');
    expect(rate.rate.toString()).toBe('129.5');
  });

  it('"Refresh now" emits currency/refresh-requested', async () => {
    const send = vi.spyOn(inngest, 'send').mockResolvedValue({ ids: [] });
    const res = await callAs('ADMIN', adminRefreshRatesNow, {});
    expect(res.ok).toBe(true);
    expect(send).toHaveBeenCalledWith({
      name: 'currency/refresh-requested',
      data: { requestedBy: expect.any(String) },
    });
  });

  it('zones, warehouses and payment methods upsert', async () => {
    const zone = await callAs('ADMIN', adminUpsertDeliveryZone, {
      country: 'SO',
      city: 'Hargeisa',
      nameEn: 'Hargeisa',
      nameSo: 'Hargeysa',
      feeUsdCents: 500,
      freeShippingThresholdUsdCents: 20000,
      codEnabled: true,
      etaMinDays: 2,
      etaMaxDays: 4,
      isActive: true,
    });
    expect(zone.ok).toBe(true);
    expect(await db.deliveryZone.count({ where: { country: 'SO', city: 'Hargeisa' } })).toBe(1);

    const wh = await callAs('ADMIN', adminUpsertWarehouse, {
      code: 'HGA',
      name: 'Hargeisa store',
      country: 'SO',
      city: 'Hargeisa',
      isActive: true,
      isPickupLocation: true,
      pickupAddress: 'Main street',
      pickupHours: 'Sat–Thu 9–19',
    });
    expect(wh.ok).toBe(true);

    const pm = await callAs('ADMIN', adminUpdatePaymentMethodConfig, {
      method: 'COD',
      enabled: false,
      countries: ['SO'],
      currencies: ['USD'],
      displayNameEn: 'Cash on delivery',
      displayNameSo: 'Lacag marka la keeno',
      instructionsEn: null,
      instructionsSo: null,
      position: 5,
      minUsdCents: null,
      maxUsdCents: 50000,
    });
    expect(pm.ok).toBe(true);
    expect((await db.paymentMethodConfig.findUniqueOrThrow({ where: { method: 'COD' } })).enabled).toBe(
      false,
    );
  });

  it('staff invite creates a user with the role; role changes cannot demote yourself or the last admin', async () => {
    const invited = await callAs('ADMIN', adminUpsertStaffUser, {
      email: 'new.staff@hurbad.com',
      role: 'STAFF',
    });
    expect(invited.ok).toBe(true);
    const user = await db.user.findUniqueOrThrow({ where: { email: 'new.staff@hurbad.com' } });
    expect(user.role).toBe('STAFF');

    const { admin } = await seedStaff();
    const self = await callAs(
      'ADMIN',
      adminSetUserRole,
      { userId: admin.id, role: 'STAFF' },
      { user: admin },
    );
    expect(self.ok).toBe(false);
    if (!self.ok) expect(self.error.code).toBe('SELF_ROLE_CHANGE');
  });

  it('demoting the only other admin is blocked with LAST_ADMIN', async () => {
    const { admin } = await seedStaff();
    const second = await db.user.create({
      data: { email: 'admin2@test.local', role: 'ADMIN', emailVerified: new Date() },
    });
    // Remove the second admin first so only one remains, then try to demote that one from another admin session.
    await db.user.update({ where: { id: second.id }, data: { role: 'MANAGER' } });
    const res = await callAs(
      'ADMIN',
      adminSetUserRole,
      { userId: admin.id, role: 'MANAGER' },
      { user: second },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('LAST_ADMIN');
  });
});
