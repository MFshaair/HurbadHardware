import type { CountryCode, Warehouse } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { db, type DbClient } from '@/lib/db';
import { AppError } from '@/lib/errors';

export type { DbClient };

export async function warehouseForCountry(country: CountryCode, client: DbClient = db): Promise<Warehouse> {
  const wh = await client.warehouse.findFirst({
    where: { country, isActive: true },
    orderBy: { code: 'asc' },
  });
  if (!wh) throw new AppError('DELIVERY_ZONE_UNAVAILABLE', `No active warehouse for ${country}`);
  return wh;
}

export async function getAvailableMany(
  variantIds: string[],
  warehouseId: string,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<Map<string, number>> {
  const result = new Map<string, number>(variantIds.map((id) => [id, 0]));
  if (variantIds.length === 0) return result;
  const rows = await client.$queryRaw<{ variantId: string; available: number }[]>`
    SELECT il."variantId",
           GREATEST(0, il."onHand" - COALESCE((
             SELECT SUM(r."quantity")::int FROM "StockReservation" r
             WHERE r."variantId" = il."variantId" AND r."warehouseId" = il."warehouseId"
               AND r."status" = 'ACTIVE' AND r."expiresAt" > ${now}
           ), 0))::int AS available
    FROM "InventoryLevel" il
    WHERE il."warehouseId" = ${warehouseId} AND il."variantId" IN (${Prisma.join(variantIds)})`;
  for (const r of rows) result.set(r.variantId, r.available);
  return result;
}

export async function getAvailable(
  variantId: string,
  warehouseId: string,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<number> {
  return (await getAvailableMany([variantId], warehouseId, client, now)).get(variantId) ?? 0;
}

export async function getAvailableForCountry(
  variantId: string,
  country: CountryCode,
  client: DbClient = db,
  now: Date = new Date(),
): Promise<number> {
  const wh = await client.warehouse.findFirst({
    where: { country, isActive: true },
    orderBy: { code: 'asc' },
  });
  if (!wh) return 0;
  return getAvailable(variantId, wh.id, client, now);
}
