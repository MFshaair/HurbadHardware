import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../truncate';
import { seedStaff, callAs } from '../admin-ctx';
import { createProduct, createUser } from '../../fixtures/factories';
import { db } from '@/lib/db';
import { adminModerateReview } from '@/features/reviews/admin-actions';
import { adminAnswerQuestion, adminRejectQuestion } from '@/features/questions/admin-actions';

describe('moderation', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedStaff();
  });

  it('approving a review recomputes the product rating; rejecting removes it again', async () => {
    const product = await createProduct({});
    const user = await createUser({});
    const review = await db.review.create({
      data: {
        productId: product.id,
        userId: user.id,
        rating: 4,
        body: 'Solid phone for the price',
        status: 'PENDING',
      },
    });

    const approved = await callAs('STAFF', adminModerateReview, { reviewId: review.id, status: 'APPROVED' });
    expect(approved.ok).toBe(true);
    let p = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(Number(p.ratingAvg)).toBe(4);
    expect(p.ratingCount).toBe(1);

    const rejected = await callAs('STAFF', adminModerateReview, {
      reviewId: review.id,
      status: 'REJECTED',
      note: 'Off topic',
    });
    expect(rejected.ok).toBe(true);
    p = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(p.ratingCount).toBe(0);
    expect(Number(p.ratingAvg)).toBe(0);
    expect((await db.review.findUniqueOrThrow({ where: { id: review.id } })).moderationNote).toBe(
      'Off topic',
    );
  });

  it('review moderation is audited and rejects customers', async () => {
    const product = await createProduct({});
    const user = await createUser({});
    const review = await db.review.create({
      data: {
        productId: product.id,
        userId: user.id,
        rating: 5,
        body: 'Great value for money',
        status: 'PENDING',
      },
    });
    expect(
      (await callAs('CUSTOMER', adminModerateReview, { reviewId: review.id, status: 'APPROVED' })).ok,
    ).toBe(false);
    await callAs('STAFF', adminModerateReview, { reviewId: review.id, status: 'APPROVED' });
    const log = await db.auditLog.findFirstOrThrow({ where: { entityType: 'Review', entityId: review.id } });
    expect(log.after).toMatchObject({ from: 'PENDING', to: 'APPROVED' });
  });

  it('answering a question publishes it; rejecting sets REJECTED', async () => {
    const product = await createProduct({});
    const user = await createUser({});
    const q1 = await db.question.create({
      data: { productId: product.id, userId: user.id, body: 'Does it support dual SIM?' },
    });
    const q2 = await db.question.create({
      data: { productId: product.id, userId: user.id, body: 'spam spam spam' },
    });

    const answered = await callAs('STAFF', adminAnswerQuestion, {
      questionId: q1.id,
      body: 'Yes, it takes two nano-SIM cards.',
    });
    expect(answered.ok).toBe(true);
    expect((await db.question.findUniqueOrThrow({ where: { id: q1.id } })).status).toBe('ANSWERED');
    const answer = await db.answer.findFirstOrThrow({ where: { questionId: q1.id } });
    expect(answer.isPublished).toBe(true);
    expect(answer.body).toContain('nano-SIM');

    expect((await callAs('STAFF', adminRejectQuestion, { questionId: q2.id, note: 'Spam' })).ok).toBe(true);
    expect((await db.question.findUniqueOrThrow({ where: { id: q2.id } })).status).toBe('REJECTED');
  });
});
