'use client';

import { useEffect } from 'react';
import { captureException } from '@sentry/nextjs';
import { Button } from '@/components/ui/button';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureException(error);
  }, [error]);
  return (
    <div className="border-line bg-surface rounded-lg border p-6">
      <h2 className="font-display text-xl">Something went wrong</h2>
      <p className="text-ink-2">Reference: {error.digest ?? 'n/a'}</p>
      <Button className="mt-4" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
