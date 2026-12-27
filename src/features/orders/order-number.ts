import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // RFC 4648 base32, uppercase
export const ORDER_NUMBER_RE = /^HH-\d{6}-[A-Z2-7]{5}$/;

export function generateOrderNumber(
  now = new Date(),
  rng: () => number = () => randomInt(0, 32) / 32,
): string {
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  let tail = '';
  for (let i = 0; i < 5; i += 1) tail += ALPHABET.charAt(Math.min(31, Math.floor(rng() * 32)));
  return `HH-${yy}${mm}${dd}-${tail}`;
}

function isOrderNumberCollision(e: unknown): boolean {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') return false;
  const target = (e.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target)
    ? target.includes('orderNumber')
    : JSON.stringify(target ?? '').includes('orderNumber');
}

export async function withUniqueOrderNumber<T>(
  fn: (orderNumber: string) => Promise<T>,
  attempts = 5,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn(generateOrderNumber());
    } catch (e) {
      if (!isOrderNumberCollision(e)) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}
