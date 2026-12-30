import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth-rbac';
import { getAdminCoupon, getCouponScopeOptions } from '@/features/coupons/admin-queries';
import { CouponEditor, type CouponDraft } from '@/components/admin/coupons/CouponEditor';

export const dynamic = 'force-dynamic';

const EMPTY: CouponDraft = {
  code: '',
  type: 'PERCENT',
  valueBps: 1000,
  valueUsdCents: null,
  maxDiscountUsdCents: null,
  minSubtotalUsdCents: 0,
  firstOrderOnly: false,
  perUserLimit: 1,
  globalLimit: null,
  startsAt: null,
  endsAt: null,
  isActive: true,
  categoryIds: [],
  brandIds: [],
  productIds: [],
};

export default async function AdminCouponPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('MANAGER');
  const { id } = await params;
  const options = await getCouponScopeOptions();
  if (id === 'new') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl">New coupon</h1>
        <CouponEditor initial={EMPTY} {...options} />
      </div>
    );
  }
  const coupon = await getAdminCoupon(id);
  if (!coupon) notFound();
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">
        Coupon <code className="font-mono">{coupon.code}</code>
      </h1>
      <p className="text-sm text-ink-2 dark:text-on-dark-2">Redeemed {coupon.redemptionCount} time(s).</p>
      <CouponEditor initial={coupon} {...options} />
    </div>
  );
}
