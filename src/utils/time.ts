export function nowIso(): string {
  return new Date().toISOString();
}

export function secondsSince(startMs: number): number {
  return Date.now() - startMs;
}
