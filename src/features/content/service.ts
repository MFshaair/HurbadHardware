import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { UpsertBannerInput, UpsertCollectionInput, UpsertContentPageInput } from './schemas';

export async function upsertBanner(input: UpsertBannerInput) {
  const before = input.id ? await db.banner.findUnique({ where: { id: input.id } }) : null;
  if (input.id && !before) throw new AppError('NOT_FOUND', 'Banner not found', undefined, 404);
  const data = {
    titleEn: input.titleEn,
    titleSo: input.titleSo,
    subtitleEn: input.subtitleEn,
    subtitleSo: input.subtitleSo,
    ctaLabelEn: input.ctaLabelEn,
    ctaLabelSo: input.ctaLabelSo,
    ctaHref: input.ctaHref,
    imageKey: input.imageKey,
    mobileImageKey: input.mobileImageKey,
    position: input.position,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    isActive: input.isActive,
  };
  const after = before
    ? await db.banner.update({ where: { id: before.id }, data })
    : await db.banner.create({ data });
  return { before, after };
}

export async function upsertCollection(input: UpsertCollectionInput) {
  return db.$transaction(async (tx) => {
    const before = input.id
      ? await tx.collection.findUnique({ where: { id: input.id }, include: { items: true } })
      : null;
    if (input.id && !before) throw new AppError('NOT_FOUND', 'Collection not found', undefined, 404);
    const data = {
      slug: input.slug,
      titleEn: input.titleEn,
      titleSo: input.titleSo,
      position: input.position,
      isActive: input.isActive,
    };
    const collection = before
      ? await tx.collection.update({ where: { id: before.id }, data })
      : await tx.collection.create({ data });
    await tx.collectionItem.deleteMany({ where: { collectionId: collection.id } });
    for (const [i, productId] of input.productIds.entries()) {
      await tx.collectionItem.create({ data: { collectionId: collection.id, productId, position: i } });
    }
    const after = await tx.collection.findUniqueOrThrow({
      where: { id: collection.id },
      include: { items: true },
    });
    return { before, after };
  });
}

export async function upsertContentPage(input: UpsertContentPageInput) {
  const before = input.id
    ? await db.contentPage.findUnique({ where: { id: input.id } })
    : await db.contentPage.findUnique({ where: { slug: input.slug } });
  const data = {
    slug: input.slug,
    titleEn: input.titleEn,
    titleSo: input.titleSo,
    bodyEn: input.bodyEn,
    bodySo: input.bodySo,
    isPublished: input.isPublished,
  };
  const after = before
    ? await db.contentPage.update({ where: { id: before.id }, data })
    : await db.contentPage.create({ data });
  return { before, after };
}
