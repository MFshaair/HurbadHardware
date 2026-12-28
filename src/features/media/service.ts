import { getPlaiceholder } from 'plaiceholder';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getStorage } from '@/lib/providers';
import type { CompleteUploadInput } from './schemas';

export interface CompletedMedia {
  id: string;
  key: string;
  publicUrl: string;
  blurDataUrl: string | null;
  width: number | null;
  height: number | null;
}

/** Called after the browser's PUT to the presigned URL succeeds: probe dimensions, build the
 * blur placeholder, persist ProductMedia. */
export async function completeUpload(input: CompleteUploadInput): Promise<CompletedMedia> {
  const storage = getStorage();
  const buffer = await storage.get(input.key);
  const { base64, metadata } = await getPlaiceholder(buffer, { size: 10 });
  const media = await db.productMedia.create({
    data: {
      productId: input.productId,
      variantId: input.variantId ?? null,
      kind: 'IMAGE',
      key: input.key,
      alt: input.alt ?? null,
      width: metadata.width,
      height: metadata.height,
      blurDataUrl: base64,
      position: input.position,
    },
    select: { id: true, key: true, blurDataUrl: true, width: true, height: true },
  });
  return { ...media, publicUrl: storage.publicUrl(media.key) };
}

export async function reorderMedia(
  productId: string,
  order: { id: string; position: number }[],
): Promise<void> {
  await db.$transaction(
    order.map((o) =>
      db.productMedia.update({ where: { id: o.id, productId }, data: { position: o.position } }),
    ),
  );
}

export interface DeletedMedia {
  id: string;
  key: string;
  productId: string;
}

export async function deleteMedia(mediaId: string): Promise<DeletedMedia> {
  const media = await db.productMedia.findUnique({
    where: { id: mediaId },
    select: { id: true, key: true, productId: true },
  });
  if (!media) throw new AppError('NOT_FOUND', 'Media not found', undefined, 404);
  await db.productMedia.delete({ where: { id: mediaId } });
  await getStorage().delete(media.key);
  return media;
}
