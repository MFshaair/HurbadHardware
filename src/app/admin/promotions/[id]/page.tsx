import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth-rbac';
import { getAdminPromotion, getPromotionTargets } from '@/features/pricing/promotions-admin';
import { PromotionEditor } from '@/components/admin/promotions/PromotionEditor';

export const dynamic = 'force-dynamic';

export default async function AdminPromotionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ productId?: string }>;
}) {
  await requireRole('MANAGER');
  const [{ id }, sp, targets] = await Promise.all([params, searchParams, getPromotionTargets()]);
  if (id === 'new') {
    const now = new Date();
    const inAWeek = new Date(now.getTime() + 7 * 86_400_000);
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl">New promotion</h1>
        <PromotionEditor
          initial={{
            name: '',
            productId: sp.productId ?? null,
            variantId: null,
            promotionPriceUsdCents: 1000,
            startsAt: now.toISOString(),
            endsAt: inAWeek.toISOString(),
            badgeText: 'Flash Sale',
          }}
          {...targets}
        />
      </div>
    );
  }
  const promotion = await getAdminPromotion(id);
  if (!promotion) notFound();
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">{promotion.name}</h1>
      <PromotionEditor initial={promotion} {...targets} />
    </div>
  );
}
