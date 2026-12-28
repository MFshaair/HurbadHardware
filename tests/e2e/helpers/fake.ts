import type { APIRequestContext } from '@playwright/test';

export interface FakeMessage {
  channel: 'WHATSAPP' | 'SMS' | 'EMAIL';
  templateKey: string;
  to: string;
  locale: string;
  vars: Record<string, string | number>;
  sentAt: string;
  providerMessageId: string;
}

/** /__fake/messages returns OutboundMessage + {sentAt, providerMessageId} — no rendered `body`. */
export async function readFakeMessages(request: APIRequestContext, to: string): Promise<FakeMessage[]> {
  const res = await request.get(`/__fake/messages?to=${encodeURIComponent(to)}`);
  if (!res.ok()) return [];
  return (await res.json()) as FakeMessage[];
}

export async function driveOrderAsStaff(
  request: APIRequestContext,
  body: { orderNumber: string; to?: string; captureCod?: boolean },
): Promise<void> {
  const res = await request.post('/__fake/order-admin', { data: body });
  if (!res.ok()) throw new Error(`__fake/order-admin failed: ${res.status()}`);
}

/** Drains events recorded by the fake Inngest client and runs the notification dispatch handler
 * directly — there is no Inngest Dev Server in e2e to pick them up otherwise. */
export async function runFakeInngest(request: APIRequestContext): Promise<void> {
  const res = await request.post('/__fake/inngest-run');
  if (!res.ok()) throw new Error(`__fake/inngest-run failed: ${res.status()}`);
}
