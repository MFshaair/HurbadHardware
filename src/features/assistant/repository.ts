import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/** prisma/schema.prisma AssistantConversation.messages: "capped at 20 entries". */
export const MAX_STORED_MESSAGES = 20;

/** What we persist per turn: the visible text plus the slugs whose cards were shown. */
export interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  productSlugs?: string[];
}

function toStoredMessage(value: Prisma.JsonValue): StoredMessage | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.role !== 'user' && v.role !== 'assistant') return null;
  if (typeof v.content !== 'string') return null;
  if (v.productSlugs !== undefined && !Array.isArray(v.productSlugs)) return null;
  return { role: v.role, content: v.content, productSlugs: v.productSlugs as string[] | undefined };
}

function parseMessages(raw: Prisma.JsonValue): StoredMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(toStoredMessage).filter((m): m is StoredMessage => m !== null);
}

/** Loads a conversation only when it belongs to this session key (11-security.md §2 ownership check). */
export async function loadConversation(
  id: string | null,
  sessionKey: string,
): Promise<{ id: string | null; messages: StoredMessage[] }> {
  if (!id) return { id: null, messages: [] };
  const row = await db.assistantConversation.findFirst({ where: { id, sessionKey } });
  if (!row) return { id: null, messages: [] };
  return { id: row.id, messages: parseMessages(row.messages) };
}

export async function saveConversation(input: {
  id: string | null;
  sessionKey: string;
  userId: string | null;
  messages: StoredMessage[];
}): Promise<string> {
  const capped = input.messages.slice(-MAX_STORED_MESSAGES);
  const data = { messages: capped as unknown as Prisma.InputJsonValue, userId: input.userId };

  if (input.id) {
    const updated = await db.assistantConversation.updateMany({
      where: { id: input.id, sessionKey: input.sessionKey },
      data,
    });
    if (updated.count === 1) return input.id;
  }

  const created = await db.assistantConversation.create({
    data: { sessionKey: input.sessionKey, ...data },
  });
  return created.id;
}
