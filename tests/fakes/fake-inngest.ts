export interface FakeInngestSentEvent {
  name: string;
  data: unknown;
  id?: string;
}

const sent: FakeInngestSentEvent[] = [];

export function fakeInngestEvents(): readonly FakeInngestSentEvent[] {
  return sent;
}

export function resetFakeInngestEvents(): void {
  sent.length = 0;
}

export function recordFakeInngestEvent(event: FakeInngestSentEvent): void {
  sent.push(event);
}
