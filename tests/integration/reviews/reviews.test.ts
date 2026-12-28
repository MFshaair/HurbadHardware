import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { truncateAll } from '../truncate';
import { createOrder, createProduct, createUser } from '../../fixtures/factories';
import {
  isEligibleToReview,
  recomputeRating,
  submitReviewService,
  toggleHelpful,
} from '@/features/reviews/service';
import { listReviewsQuery, getReviewSummary } from '@/features/reviews/queries';
import { submitReviewSchema } from '@/features/reviews/schemas';

async function deliveredPurchase(userId: string) {
  const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 5 }] });
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
  const order = await createOrder({
    status: 'DELIVERED',
    userId,
    items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 10_000 }],
  });
  return { product, order };
}

const good = {
  rating: 5,
  title: 'Excellent',
  body: 'Battery lasts two full days and the camera is sharp.',
};

describe('review eligibility', () => {
  beforeEach(truncateAll);

  it('is true only with a DELIVERED order containing the product', async () => {
    const me = await createUser();
    const { product } = await deliveredPurchase(me.id);
    const res = await isEligibleToReview(me.id, product.id);
    expect(res.eligible).toBe(true);
    expect(res.orderItemId).not.toBeNull();

    const other = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    expect((await isEligibleToReview(me.id, other.id)).eligible).toBe(false);
  });

  it('is false while the order is only SHIPPED', async () => {
    const me = await createUser();
    const product = await createProduct({ variants: [{ priceUsdCents: 10_000, stock: 5 }] });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } });
    await createOrder({
      status: 'SHIPPED',
      userId: me.id,
      items: [{ variantId: variant.id, quantity: 1, unitPriceUsdCents: 10_000 }],
    });
    expect((await isEligibleToReview(me.id, product.id)).eligible).toBe(false);
  });
});

describe('submitReviewService', () => {
  beforeEach(truncateAll);

  it('creates a PENDING verified review and does not move the rating until approved', async () => {
    const me = await createUser({ name: 'Cabdi Xasan' });
    const { product } = await deliveredPurchase(me.id);
    const data = await submitReviewService(
      me.id,
      submitReviewSchema.parse({ productId: product.id, ...good }),
    );
    expect(data).toMatchObject({ rating: 5, isVerifiedPurchase: true, authorName: 'Cabdi X.' });
    const row = await db.review.findFirstOrThrow();
    expect(row.status).toBe('PENDING');
    expect(row.orderItemId).not.toBeNull();
    expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).ratingCount).toBe(0);
  });

  it('rejects a customer with no delivered order and a duplicate review', async () => {
    const me = await createUser();
    const stranger = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    await expect(
      submitReviewService(me.id, submitReviewSchema.parse({ productId: stranger.id, ...good })),
    ).rejects.toMatchObject({ code: 'REVIEW_NOT_ELIGIBLE' });

    const { product } = await deliveredPurchase(me.id);
    await submitReviewService(me.id, submitReviewSchema.parse({ productId: product.id, ...good }));
    await expect(
      submitReviewService(me.id, submitReviewSchema.parse({ productId: product.id, ...good })),
    ).rejects.toMatchObject({ code: 'REVIEW_ALREADY_EXISTS' });
  });

  it('rejects a body shorter than 20 characters at the schema layer', () => {
    expect(() => submitReviewSchema.parse({ productId: 'cabc123', ...good, body: 'too short' })).toThrow();
  });

  it('keeps only review image keys that belong to the caller', async () => {
    const me = await createUser();
    const { product } = await deliveredPurchase(me.id);
    const data = await submitReviewService(
      me.id,
      submitReviewSchema.parse({
        productId: product.id,
        ...good,
        imageKeys: [`reviews/${product.id}/${me.id}/aa.webp`, `reviews/${product.id}/someone-else/bb.webp`],
      }),
    );
    expect(data.imageUrls).toHaveLength(1);
  });
});

describe('recomputeRating', () => {
  beforeEach(truncateAll);

  it('averages only APPROVED reviews and rounds to one decimal', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const [a, b, c] = await Promise.all([createUser(), createUser(), createUser()]);
    await db.review.createMany({
      data: [
        { productId: product.id, userId: a.id, rating: 5, body: 'x'.repeat(20), status: 'APPROVED' },
        { productId: product.id, userId: b.id, rating: 4, body: 'x'.repeat(20), status: 'APPROVED' },
        { productId: product.id, userId: c.id, rating: 1, body: 'x'.repeat(20), status: 'PENDING' },
      ],
    });
    await db.$transaction((tx) => recomputeRating(product.id, tx));
    const row = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(Number(row.ratingAvg)).toBeCloseTo(4.5, 5);
    expect(row.ratingCount).toBe(2);
  });

  it('resets to zero when the last approved review disappears', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    await db.product.update({ where: { id: product.id }, data: { ratingAvg: 4.5, ratingCount: 2 } });
    await db.$transaction((tx) => recomputeRating(product.id, tx));
    const row = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(Number(row.ratingAvg)).toBe(0);
    expect(row.ratingCount).toBe(0);
  });
});

describe('listReviewsQuery and helpful votes', () => {
  beforeEach(truncateAll);

  it('lists approved reviews with a summary and supports the sorts', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const [a, b] = await Promise.all([createUser(), createUser()]);
    await db.review.createMany({
      data: [
        {
          productId: product.id,
          userId: a.id,
          rating: 5,
          body: 'a'.repeat(20),
          status: 'APPROVED',
          helpfulCount: 1,
        },
        {
          productId: product.id,
          userId: b.id,
          rating: 3,
          body: 'b'.repeat(20),
          status: 'APPROVED',
          helpfulCount: 7,
        },
      ],
    });
    const res = await listReviewsQuery({ productId: product.id, page: 1, sort: 'helpful', viewerId: null });
    expect(res.total).toBe(2);
    expect(res.items[0]?.helpfulCount).toBe(7);
    expect(res.summary).toMatchObject({ avg: 4, total: 2, counts: { '5': 1, '3': 1 } });

    const summary = await getReviewSummary(product.id);
    expect(summary).toMatchObject({ avg: 4, total: 2 });
  });

  it('toggles a helpful vote once per user', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const author = await createUser();
    const voter = await createUser();
    const review = await db.review.create({
      data: { productId: product.id, userId: author.id, rating: 4, body: 'x'.repeat(20), status: 'APPROVED' },
    });
    expect(await toggleHelpful(voter.id, review.id)).toMatchObject({ helpfulCount: 1 });
    expect(await toggleHelpful(voter.id, review.id)).toMatchObject({ helpfulCount: 0 });
    expect(await db.reviewVote.count({ where: { reviewId: review.id } })).toBe(0);
  });

  it('marks votedByMe only for the viewer who voted', async () => {
    const product = await createProduct({ variants: [{ priceUsdCents: 5000, stock: 1 }] });
    const author = await createUser();
    const voter = await createUser();
    const other = await createUser();
    const review = await db.review.create({
      data: { productId: product.id, userId: author.id, rating: 4, body: 'x'.repeat(20), status: 'APPROVED' },
    });
    await toggleHelpful(voter.id, review.id);
    const asVoter = await listReviewsQuery({
      productId: product.id,
      page: 1,
      sort: 'recent',
      viewerId: voter.id,
    });
    const asOther = await listReviewsQuery({
      productId: product.id,
      page: 1,
      sort: 'recent',
      viewerId: other.id,
    });
    expect(asVoter.items[0]?.votedByMe).toBe(true);
    expect(asOther.items[0]?.votedByMe).toBe(false);
  });
});
