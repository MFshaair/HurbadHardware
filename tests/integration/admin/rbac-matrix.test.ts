import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { Role } from '@prisma/client';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createOrder, createProduct } from '../../fixtures/factories';
import { db } from '@/lib/db';
import type { ActionResult } from '@/lib/errors';
import { adminGlobalSearch, adminListAuditLog } from '@/features/admin/admin-actions';
import { adminGetDashboard } from '@/features/admin/dashboard-actions';
import { adminSetProductStatus, adminUpsertCategory } from '@/features/catalog/admin-actions';
import { adminAdjustStock, adminExportMovementsCsv } from '@/features/inventory/admin-actions';
import { adminRequestRefund, adminTransitionOrder } from '@/features/orders/admin-actions';
import { adminModerateReview } from '@/features/reviews/admin-actions';
import { adminBlockCustomer, adminExportCustomer } from '@/features/users/admin-actions';
import { adminUpsertCoupon } from '@/features/coupons/admin-actions';
import { adminExportOrdersCsv } from '@/features/admin/reports-actions';
import { adminUpdateExchangeRate, adminUpsertStaffUser } from '@/features/admin/settings-actions';

interface Case {
  name: string;
  run: (role: Role | null) => Promise<ActionResult<unknown>>;
  allowed: Role[];
}

/**
 * The matrix mirrors 09-admin.md §1 exactly. A case is "allowed" when the action does NOT
 * fail with FORBIDDEN/UNAUTHENTICATED; a domain error such as VALIDATION_ERROR still counts as allowed.
 */
describe('RBAC matrix', () => {
  let ids: {
    productId: string;
    categoryId: string;
    variantId: string;
    warehouseId: string;
    orderId: string;
    paymentId: string;
    reviewId: string;
    customerId: string;
  };

  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
    const product = await createProduct({ variants: [{ priceUsdCents: 9900, stock: 3 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    const warehouse = await db.warehouse.findFirstOrThrow();
    const category = await db.category.findFirstOrThrow();
    const order = await createOrder({ status: 'CONFIRMED', paid: true, paymentMethod: 'EVC_PLUS' });
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const customer = await db.user.findFirstOrThrow({ where: { role: 'CUSTOMER' } });
    const review = await db.review.create({
      data: { productId: product.id, userId: customer.id, rating: 5, body: 'Excellent build quality' },
    });
    ids = {
      productId: product.id,
      categoryId: category.id,
      variantId: variant.id,
      warehouseId: warehouse.id,
      orderId: order.id,
      paymentId: payment.id,
      reviewId: review.id,
      customerId: customer.id,
    };
  });

  // ExchangeRate is a reference table kept across tests (tests/integration/truncate.ts); the
  // ADMIN-role pass through the matrix actually executes adminUpdateExchangeRate (KES, overridden),
  // which would otherwise leak into every later integration test that depends on KES's seeded rate.
  afterAll(async () => {
    const { seedReference } = await import('../../../prisma/seed/index');
    await seedReference();
  });

  const ALL: Role[] = ['CUSTOMER', 'STAFF', 'MANAGER', 'ADMIN'];
  const STAFF_UP: Role[] = ['STAFF', 'MANAGER', 'ADMIN'];
  const MANAGER_UP: Role[] = ['MANAGER', 'ADMIN'];
  const ADMIN_ONLY: Role[] = ['ADMIN'];

  const cases = (): Case[] => [
    { name: 'adminGetDashboard', allowed: STAFF_UP, run: (r) => callAs(r, adminGetDashboard, {}) },
    { name: 'adminGlobalSearch', allowed: STAFF_UP, run: (r) => callAs(r, adminGlobalSearch, { q: 'test' }) },
    {
      name: 'adminAdjustStock',
      allowed: STAFF_UP,
      run: (r) =>
        callAs(r, adminAdjustStock, {
          variantId: ids.variantId,
          warehouseId: ids.warehouseId,
          delta: 1,
          reason: 'RECEIVE',
        }),
    },
    {
      name: 'adminTransitionOrder',
      allowed: STAFF_UP,
      run: (r) => callAs(r, adminTransitionOrder, { orderId: ids.orderId, to: 'PROCESSING' }),
    },
    {
      name: 'adminModerateReview',
      allowed: STAFF_UP,
      run: (r) => callAs(r, adminModerateReview, { reviewId: ids.reviewId, status: 'APPROVED' }),
    },
    {
      name: 'adminExportCustomer',
      allowed: STAFF_UP,
      run: (r) => callAs(r, adminExportCustomer, { userId: ids.customerId }),
    },
    {
      name: 'adminSetProductStatus',
      allowed: MANAGER_UP,
      run: (r) => callAs(r, adminSetProductStatus, { productId: ids.productId, status: 'DRAFT' }),
    },
    {
      name: 'adminUpsertCategory',
      allowed: MANAGER_UP,
      run: (r) =>
        callAs(r, adminUpsertCategory, {
          id: ids.categoryId,
          slug: 'rbac-test',
          parentId: null,
          position: 0,
          imageKey: null,
          iconName: null,
          isActive: true,
          attributeSetId: null,
          translations: [
            { locale: 'en', name: 'RBAC' },
            { locale: 'so', name: 'RBAC' },
          ],
        }),
    },
    {
      name: 'adminUpsertCoupon',
      allowed: MANAGER_UP,
      run: (r) =>
        callAs(r, adminUpsertCoupon, {
          code: 'RBAC10',
          type: 'PERCENT',
          valueBps: 1000,
          valueUsdCents: null,
          maxDiscountUsdCents: null,
          minSubtotalUsdCents: 0,
          firstOrderOnly: false,
          perUserLimit: null,
          globalLimit: null,
          startsAt: null,
          endsAt: null,
          isActive: true,
          categoryIds: [],
          brandIds: [],
          productIds: [],
        }),
    },
    {
      name: 'adminRequestRefund',
      allowed: MANAGER_UP,
      run: (r) =>
        callAs(r, adminRequestRefund, {
          orderId: ids.orderId,
          paymentId: ids.paymentId,
          amountUsdCents: 100,
          reason: 'RBAC probe',
          restock: false,
        }),
    },
    { name: 'adminListAuditLog', allowed: MANAGER_UP, run: (r) => callAs(r, adminListAuditLog, { page: 1 }) },
    {
      name: 'adminExportOrdersCsv',
      allowed: MANAGER_UP,
      run: (r) =>
        callAs(r, adminExportOrdersCsv, {
          dateFrom: '2026-01-01T00:00:00.000Z',
          dateTo: '2027-01-01T00:00:00.000Z',
        }),
    },
    {
      name: 'adminExportMovementsCsv',
      allowed: MANAGER_UP,
      run: (r) => callAs(r, adminExportMovementsCsv, { page: 1 }),
    },
    {
      name: 'adminBlockCustomer',
      allowed: ADMIN_ONLY,
      run: (r) =>
        callAs(r, adminBlockCustomer, { userId: ids.customerId, isBlocked: true, reason: 'RBAC probe' }),
    },
    {
      name: 'adminUpdateExchangeRate',
      allowed: ADMIN_ONLY,
      run: (r) =>
        callAs(r, adminUpdateExchangeRate, { currency: 'KES', rate: '130.00000000', override: true }),
    },
    {
      name: 'adminUpsertStaffUser',
      allowed: ADMIN_ONLY,
      run: (r) => callAs(r, adminUpsertStaffUser, { email: `rbac-${Date.now()}@hurbad.com`, role: 'STAFF' }),
    },
  ];

  for (const role of [null, ...ALL] as (Role | null)[]) {
    it(`enforces the matrix for ${role ?? 'anonymous'}`, async () => {
      for (const c of cases()) {
        const result = await c.run(role);
        const denied =
          !result.ok && (result.error.code === 'FORBIDDEN' || result.error.code === 'UNAUTHENTICATED');
        const shouldAllow = role !== null && c.allowed.includes(role);
        expect({ case: c.name, role, denied }).toEqual({ case: c.name, role, denied: !shouldAllow });
      }
    });
  }
});
