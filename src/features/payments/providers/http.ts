import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export interface FetchJsonOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  provider: string;
}

/**
 * Every provider HTTP call goes through here so timeouts map to one error code. `url` is a
 * trusted internal parameter, not user input — every real caller (daraja.ts, telebirr.ts,
 * waafipay.ts) passes a template literal built from an `env.*`/config base URL plus a fixed
 * path, confirmed across all of them (11 §11 SSRF).
 */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, opts.timeoutMs ?? 20_000);
  try {
    const res = await fetch(url, {
      // check-ssrf-allow: see the function doc comment above.
      method: opts.method ?? 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text === '' ? null : JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }
    if (!res.ok) {
      logger.warn('payment provider returned a non-2xx response', {
        provider: opts.provider,
        url,
        status: res.status,
      });
      throw new AppError(
        'PAYMENT_PROVIDER_REJECTED',
        `${opts.provider} responded ${res.status}`,
        { status: res.status, body: parsed },
        502,
      );
    }
    return parsed as T;
  } catch (e) {
    if (e instanceof AppError) throw e;
    const aborted = e instanceof Error && e.name === 'AbortError';
    logger.error('payment provider unreachable', { provider: opts.provider, url, aborted, err: e });
    throw new AppError('PAYMENT_PROVIDER_UNREACHABLE', `${opts.provider} is unreachable`, { aborted }, 504);
  } finally {
    clearTimeout(timer);
  }
}
