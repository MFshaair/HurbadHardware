import { db } from '@/lib/db';
import { getStorage } from '@/lib/providers';

export async function listAdminContent() {
  const [banners, collections, pages, products] = await Promise.all([
    db.banner.findMany({ orderBy: { position: 'asc' } }),
    db.collection.findMany({
      orderBy: { position: 'asc' },
      include: { items: { orderBy: { position: 'asc' }, select: { productId: true } } },
    }),
    db.contentPage.findMany({ orderBy: { slug: 'asc' } }),
    db.product.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      take: 500,
      select: { id: true, name: true, sku: true },
    }),
  ]);
  const storage = getStorage();
  return {
    banners: banners.map((b) => ({
      ...b,
      imageUrl: storage.publicUrl(b.imageKey),
      mobileImageUrl: b.mobileImageKey ? storage.publicUrl(b.mobileImageKey) : null,
      startsAt: b.startsAt?.toISOString() ?? null,
      endsAt: b.endsAt?.toISOString() ?? null,
    })),
    collections: collections.map((c) => ({
      id: c.id,
      slug: c.slug,
      titleEn: c.titleEn,
      titleSo: c.titleSo,
      position: c.position,
      isActive: c.isActive,
      productIds: c.items.map((i) => i.productId),
    })),
    pages: pages.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() })),
    productOptions: products.map((p) => ({ id: p.id, label: `${p.name} (${p.sku})` })),
  };
}
