import { notFound } from 'next/navigation';
import { getAdminSession } from '@/lib/auth-rbac';
import { getAdminOrder } from '@/features/orders/admin-detail-query';
import { PackingSlip } from '@/components/admin/orders/PackingSlip';
import { PrintButton } from '@/components/admin/orders/PrintButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Packing slip', robots: { index: false, follow: false } };

export default async function PackingSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  const { id } = await params;
  const order = await getAdminOrder(id, { userId: session.user.id, role: session.user.role });
  if (!order) notFound();
  // getSetting('store.name', ...) lands in Task 22; inline the fallback until then.
  const storeName = 'Hurbad Hardware';
  return (
    <>
      <div className="p-4 print:hidden">
        <PrintButton />
      </div>
      <PackingSlip order={order} storeName={storeName} />
    </>
  );
}
