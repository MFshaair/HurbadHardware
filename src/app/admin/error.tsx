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
    <div className="rounded-lg border border-hairline bg-card p-6 dark:border-hairline-dark">
      <h2 className="font-display text-xl">Something went wrong</h2>
      <p className="text-ink-2 dark:text-on-dark-2">Reference: {error.digest ?? 'n/a'}</p>
      <Button className="mt-4" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
