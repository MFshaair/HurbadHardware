/**
 * Minimal stand-in for Inngest's `step` tools. `run` executes the callback immediately and records it;
 * `sleep`/`sleepUntil` record the delay without waiting; `sendEvent` records events. Handlers under test
 * are invoked as `fn.handler({ event, step })` — see Task 5+ for how `createFunction` handlers are exposed.
 */
export type FakeStepCall =
  | { kind: 'run'; id: string; result: unknown }
  | { kind: 'sleep'; id: string; duration: string }
  | { kind: 'sleepUntil'; id: string; until: Date }
  | { kind: 'sendEvent'; id: string; events: unknown };

export class FakeStep {
  calls: FakeStepCall[] = [];
  async run<T>(id: string, fn: () => Promise<T> | T): Promise<T> {
    const result = await fn();
    this.calls.push({ kind: 'run', id, result });
    return result;
  }
  async sleep(id: string, duration: string): Promise<void> {
    this.calls.push({ kind: 'sleep', id, duration });
  }
  async sleepUntil(id: string, until: Date | string): Promise<void> {
    this.calls.push({ kind: 'sleepUntil', id, until: new Date(until) });
  }
  async sendEvent(id: string, events: unknown): Promise<void> {
    this.calls.push({ kind: 'sendEvent', id, events });
  }
  ran(id: string): boolean {
    return this.calls.some((c) => c.kind === 'run' && c.id === id);
  }
  slept(): string[] {
    return this.calls
      .filter((c): c is Extract<FakeStepCall, { kind: 'sleep' }> => c.kind === 'sleep')
      .map((c) => c.duration);
  }
}

export function makeStep(): FakeStep {
  return new FakeStep();
}
