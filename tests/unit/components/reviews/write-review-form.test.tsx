import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';

const submitReview = vi.fn<(...args: unknown[]) => unknown>();
vi.mock('@/features/reviews/actions', () => ({
  submitReview: (...args: unknown[]) => submitReview(...args),
}));
vi.mock('@/components/reviews/review-image-upload', () => ({
  ReviewImageUpload: () => <div />,
}));

import { WriteReviewForm } from '@/components/reviews/write-review-form';

const wrap = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <WriteReviewForm productId="clp1" onSubmitted={vi.fn()} />
    </NextIntlClientProvider>,
  );

describe('WriteReviewForm', () => {
  beforeEach(() => {
    submitReview.mockReset();
  });

  it('submits the rating, title and body', async () => {
    submitReview.mockResolvedValue({ ok: true, data: { id: 'r1' } });
    wrap();
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    await userEvent.type(screen.getByLabelText('Title (optional)'), 'Excellent');
    await userEvent.type(
      screen.getByLabelText('Your review'),
      'Battery lasts two full days and the camera is sharp.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    await waitFor(() => {
      expect(submitReview).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'clp1',
          rating: 5,
          title: 'Excellent',
          body: 'Battery lasts two full days and the camera is sharp.',
        }),
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Thank you! Your review will appear once our team approves it.',
    );
  });

  it('blocks submission until the body is long enough', async () => {
    wrap();
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    await userEvent.type(screen.getByLabelText('Your review'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(await screen.findByText('Please write at least 20 characters.')).toBeInTheDocument();
    expect(submitReview).not.toHaveBeenCalled();
  });
});
