import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import {
  MAX_STORED_MESSAGES,
  loadConversation,
  saveConversation,
  type StoredMessage,
} from '@/features/assistant/repository';
import { truncateAll } from '../truncate';
import { createUser } from '../../fixtures/factories';

const msg = (i: number): StoredMessage => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `m${i}` });

describe('assistant repository', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('returns an empty conversation for a missing or unknown id', async () => {
    expect(await loadConversation(null, 'sess-1')).toEqual({ id: null, messages: [] });
    expect(await loadConversation('does-not-exist', 'sess-1')).toEqual({ id: null, messages: [] });
  });

  it('creates a conversation and reads it back', async () => {
    const id = await saveConversation({
      id: null,
      sessionKey: 'sess-1',
      userId: null,
      messages: [msg(0), msg(1)],
    });
    const loaded = await loadConversation(id, 'sess-1');
    expect(loaded.id).toBe(id);
    expect(loaded.messages).toEqual([msg(0), msg(1)]);
  });

  it('updates the same row on the second save', async () => {
    const id = await saveConversation({ id: null, sessionKey: 'sess-1', userId: null, messages: [msg(0)] });
    const same = await saveConversation({
      id,
      sessionKey: 'sess-1',
      userId: null,
      messages: [msg(0), msg(1)],
    });
    expect(same).toBe(id);
    expect(await db.assistantConversation.count()).toBe(1);
  });

  it(`caps stored messages at ${MAX_STORED_MESSAGES}, keeping the most recent`, async () => {
    const many = Array.from({ length: 26 }, (_, i) => msg(i));
    const id = await saveConversation({ id: null, sessionKey: 'sess-1', userId: null, messages: many });
    const loaded = await loadConversation(id, 'sess-1');
    expect(loaded.messages).toHaveLength(MAX_STORED_MESSAGES);
    expect(loaded.messages[0]?.content).toBe('m6');
    expect(loaded.messages.at(-1)?.content).toBe('m25');
  });

  it('does not leak another session conversation', async () => {
    const id = await saveConversation({ id: null, sessionKey: 'sess-1', userId: null, messages: [msg(0)] });
    expect(await loadConversation(id, 'sess-2')).toEqual({ id: null, messages: [] });
  });

  it('links the conversation to a signed-in user', async () => {
    const user = await createUser();
    const id = await saveConversation({ id: null, sessionKey: user.id, userId: user.id, messages: [msg(0)] });
    const row = await db.assistantConversation.findUniqueOrThrow({ where: { id } });
    expect(row.userId).toBe(user.id);
  });

  it('ignores malformed stored JSON instead of throwing', async () => {
    const row = await db.assistantConversation.create({
      data: { sessionKey: 'sess-1', messages: { nope: true } },
    });
    expect(await loadConversation(row.id, 'sess-1')).toEqual({ id: row.id, messages: [] });
  });
});
