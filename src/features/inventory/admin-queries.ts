import type { Prisma, StockMovementType } from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from '@/features/admin/table-params';
import { toCsv } from '@/lib/csv';
import type { InventoryLedgerInput } from './schemas';

export interface InventoryRowDTO {
  variantId: string;
  warehouseId: string;
  productId: string;
  productName: string;
  variantLabel: string;
  sku: string;
  warehouseCode: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  threshold: number;
  isLow: boolean;
}

export async function listInventory(p: {
  q?: string;
  warehouseId?: string;
  lowStock?: boolean;
  page: number;
}): Promise<{ items: InventoryRowDTO[]; total: number }> {
  const where: Prisma.InventoryLevelWhereInput = {
    ...(p.warehouseId ? { warehouseId: p.warehouseId } : {}),
    ...(p.q
      ? {
          variant: {
            OR: [
              { sku: { contains: p.q, mode: 'insensitive' } },
              { product: { name: { contains: p.q, mode: 'insensitive' } } },
            ],
          },
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db.inventoryLevel.findMany({
      where,
      ...skipTake(p.page),
      orderBy: [{ variant: { sku: 'asc' } }],
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            options: true,
            lowStockThreshold: true,
            product: { select: { id: true, name: true } },
            reservations: { where: { status: 'ACTIVE' }, select: { quantity: true, warehouseId: true } },
          },
        },
      },
    }),
    db.inventoryLevel.count({ where }),
  ]);

  const items = rows.map((l) => {
    const reserved = l.variant.reservations
      .filter((r) => r.warehouseId === l.warehouseId)
      .reduce((s, r) => s + r.quantity, 0);
    const available = Math.max(0, l.onHand - reserved);
    const options = l.variant.options as { key: string; value: string; label: { en: string; so: string } }[];
    return {
      variantId: l.variant.id,
      warehouseId: l.warehouseId,
      productId: l.variant.product.id,
      productName: l.variant.product.name,
      variantLabel: options.map((o) => o.label.en).join(' / ') || '—',
      sku: l.variant.sku,
      warehouseCode: l.warehouse.code,
      warehouseName: l.warehouse.name,
      onHand: l.onHand,
      reserved,
      available,
      threshold: l.variant.lowStockThreshold,
      isLow: available <= l.variant.lowStockThreshold,
    } satisfies InventoryRowDTO;
  });

  const filtered = p.lowStock ? items.filter((i) => i.isLow) : items;
  return { items: filtered, total: p.lowStock ? filtered.length : total };
}

export interface MovementRowDTO {
  id: string;
  createdAt: string;
  sku: string;
  productName: string;
  warehouseCode: string;
  type: StockMovementType;
  quantity: number;
  reason: string | null;
  reference: string | null;
  actor: string;
}

function ledgerWhere(p: InventoryLedgerInput): Prisma.StockMovementWhereInput {
  return {
    ...(p.variantId ? { variantId: p.variantId } : {}),
    ...(p.warehouseId ? { warehouseId: p.warehouseId } : {}),
    ...(p.type ? { type: p.type } : {}),
    ...((p.dateFrom ?? p.dateTo)
      ? {
          createdAt: {
            ...(p.dateFrom ? { gte: new Date(p.dateFrom) } : {}),
            ...(p.dateTo ? { lte: new Date(p.dateTo) } : {}),
          },
        }
      : {}),
  };
}

const LEDGER_INCLUDE = {
  variant: { select: { sku: true, product: { select: { name: true } } } },
  warehouse: { select: { code: true } },
  actor: { select: { name: true, email: true } },
} as const;

function toMovementRow(
  m: Prisma.StockMovementGetPayload<{ include: typeof LEDGER_INCLUDE }>,
): MovementRowDTO {
  return {
    id: m.id,
    createdAt: m.createdAt.toISOString(),
    sku: m.variant.sku,
    productName: m.variant.product.name,
    warehouseCode: m.warehouse.code,
    type: m.type,
    quantity: m.quantity,
    reason: m.reason,
    reference: m.reference,
    actor: m.actor?.name ?? m.actor?.email ?? 'system',
  };
}

export async function listMovements(
  p: InventoryLedgerInput,
): Promise<{ items: MovementRowDTO[]; total: number }> {
  const where = ledgerWhere(p);
  const [rows, total] = await Promise.all([
    db.stockMovement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(p.page),
      include: LEDGER_INCLUDE,
    }),
    db.stockMovement.count({ where }),
  ]);
  return { items: rows.map(toMovementRow), total };
}

/** Full ledger export (no pagination), capped at 50 000 rows. */
export async function movementsCsv(p: InventoryLedgerInput): Promise<string> {
  const rows = await db.stockMovement.findMany({
    where: ledgerWhere(p),
    orderBy: { createdAt: 'desc' },
    take: 50_000,
    include: LEDGER_INCLUDE,
  });
  return toCsv(rows.map(toMovementRow) as unknown as Record<string, string | number | null>[], [
    { key: 'createdAt', header: 'When (UTC)' },
    { key: 'sku', header: 'SKU' },
    { key: 'productName', header: 'Product' },
    { key: 'warehouseCode', header: 'Warehouse' },
    { key: 'type', header: 'Type' },
    { key: 'quantity', header: 'Quantity' },
    { key: 'reason', header: 'Reason' },
    { key: 'reference', header: 'Reference' },
    { key: 'actor', header: 'Actor' },
  ]);
}

export async function listWarehouseOptions() {
  return db.warehouse.findMany({
    where: { isActive: true },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true, country: true, city: true },
  });
}
