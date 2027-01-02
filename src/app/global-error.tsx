'use client';

import { useEffect, useState } from 'react';
import { captureException } from '@sentry/nextjs';

/**
 * Next.js's root error boundary: catches an error the root layout itself throws (the locale
 * layout's own error.tsx can't, since it runs inside that layout). Replaces the whole document,
 * so it renders its own <html>/<body> and can't use next-intl (no provider above it) — plain
 * English literals, same convention as src/app/admin/error.tsx. Never renders error.message or
 * error.stack (11 §11: error pages show an event id only).
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }): React.JSX.Element {
  const [eventId, setEventId] = useState<string>('');
  useEffect(() => {
    setEventId(captureException(error));
  }, [error]);
  return (
    <html lang="en">
      <body>
        <div style={{ maxWidth: 420, margin: '4rem auto', padding: '0 1rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 600 }}>Something went wrong</h1>
          <p style={{ marginTop: '0.5rem', color: '#6b7280' }}>
            We could not complete that request. Please try again — our team has been notified.
          </p>
          <p
            data-testid="error-event-id"
            style={{ marginTop: '1rem', fontSize: '0.75rem', color: '#9ca3af' }}
          >
            {eventId || error.digest}
          </p>
        </div>
      </body>
    </html>
  );
}
