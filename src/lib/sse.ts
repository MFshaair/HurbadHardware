/** Server-Sent Events frame. JSON encoding keeps newlines out of the wire format. */
export function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
