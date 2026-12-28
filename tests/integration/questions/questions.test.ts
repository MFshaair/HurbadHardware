import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createProduct, createUser } from '../../fixtures/factories';
import { askQuestionService } from '@/features/questions/service';
import { listQuestionsQuery } from '@/features/questions/queries';
import { askQuestionSchema } from '@/features/questions/schemas';

describe('questions', () => {
  beforeEach(truncateAll);

  it('any signed-in user may ask; the question starts PENDING and is not public', async () => {
    const me = await createUser({ name: 'Cabdi Xasan' });
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const data = await askQuestionService(me.id, product.id, 'Does it support dual SIM?');
    expect(data.authorName).toBe('Cabdi X.');
    expect((await db.question.findFirstOrThrow()).status).toBe('PENDING');

    const list = await listQuestionsQuery({ productId: product.id, page: 1 });
    expect(list.total).toBe(0);
  });

  it('lists ANSWERED questions with their published answers only', async () => {
    const asker = await createUser({ name: 'Cabdi Xasan' });
    const staff = await createUser({ role: 'STAFF', name: 'Hurbad Support' });
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const q = await db.question.create({
      data: { productId: product.id, userId: asker.id, body: 'Dual SIM?', status: 'ANSWERED' },
    });
    await db.answer.create({
      data: { questionId: q.id, userId: staff.id, body: 'Yes, it takes two nano SIMs.', isPublished: true },
    });
    await db.answer.create({
      data: { questionId: q.id, userId: staff.id, body: 'internal draft', isPublished: false },
    });

    const list = await listQuestionsQuery({ productId: product.id, page: 1 });
    expect(list.total).toBe(1);
    expect(list.items[0]?.answers).toHaveLength(1);
    expect(list.items[0]?.answers[0]?.body).toBe('Yes, it takes two nano SIMs.');
  });

  it('rejects a question against a product that does not exist', async () => {
    const me = await createUser();
    await expect(
      askQuestionService(me.id, 'cnonexistent', 'Does it support dual SIM?'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects a body outside 10..500 characters at the schema layer', () => {
    expect(() => askQuestionSchema.parse({ productId: 'cabc123', body: 'short' })).toThrow();
    expect(() => askQuestionSchema.parse({ productId: 'cabc123', body: 'x'.repeat(501) })).toThrow();
  });

  it('only counts and paginates ANSWERED questions', async () => {
    const asker = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    await db.question.create({
      data: { productId: product.id, userId: asker.id, body: 'Pending one', status: 'PENDING' },
    });
    const list = await listQuestionsQuery({ productId: product.id, page: 1 });
    expect(list.total).toBe(0);
    expect(list.items).toHaveLength(0);
  });
});
