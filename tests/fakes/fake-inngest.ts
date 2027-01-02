import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export interface FakeInngestSentEvent {
  name: string;
  data: unknown;
  id?: string;
}

/**
 * Backed by a newline-delimited JSON file, not an in-memory array: `inngest.send` (called from a
 * Server Action) and `/__fake/inngest-run` (a route handler that later drains these events) are
 * two separate requests, and in a production Next.js build they can be served by separately-
 * bundled chunks that do not share one module's in-memory state — the exact same gap
 * tests/fakes/fake-storage.ts had to work around for `put`/`get`. The filesystem is the one thing
 * every chunk in the same container shares.
 */
const file = join(tmpdir(), 'hurbad-fake-inngest-events.ndjson');

export function fakeInngestEvents(): readonly FakeInngestSentEvent[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as FakeInngestSentEvent);
}

export function resetFakeInngestEvents(): void {
  rmSync(file, { force: true });
}

export function recordFakeInngestEvent(event: FakeInngestSentEvent): void {
  appendFileSync(file, `${JSON.stringify(event)}\n`);
}
