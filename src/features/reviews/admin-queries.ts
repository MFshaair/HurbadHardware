import type { ReviewStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';
import { skipTake } from '@/features/admin/table-params';

export interface AdminReviewRowDTO {
  id: string;
  productId: string;
  productName: string;
  rating: number;
  title: string | null;
  body: string;
  imageUrls: string[];
  status: ReviewStatus;
  isVerifiedPurchase: boolean;
  moderationNote: string | null;
  author: string;
  createdAt: string;
}

export async function listAdminReviews(p: {
  status: ReviewStatus;
  page: number;
}): Promise<{ items: AdminReviewRowDTO[]; total: number; pendingCount: number }> {
  const where = { status: p.status };
  const [rows, total, pendingCount] = await Promise.all([
    db.review.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      ...skipTake(p.page),
      include: {
        product: { select: { id: true, name: true } },
        user: { select: { name: true, phone: true, email: true } },
      },
    }),
    db.review.count({ where }),
    db.review.count({ where: { status: 'PENDING' } }),
  ]);
  const storage = getStorage();
  return {
    items: rows.map((r): AdminReviewRowDTO => ({
      id: r.id,
      productId: r.product.id,
      productName: r.product.name,
      rating: r.rating,
      title: r.title,
      body: r.body,
      imageUrls: r.imageKeys.map((k) => storage.publicUrl(k)),
      status: r.status,
      isVerifiedPurchase: r.isVerifiedPurchase,
      moderationNote: r.moderationNote,
      author: r.user.name ?? r.user.phone ?? r.user.email ?? 'customer',
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    pendingCount,
  };
}
