export function extractJsonObject(raw: string): string {
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");

  if (first === -1 || last === -1 || last <= first) {
    throw new Error("No JSON object boundaries found");
  }

  return raw.slice(first, last + 1);
}

export function parseJsonWithBoundaryRecovery<T>(raw: string): T {
  const json = extractJsonObject(raw);
  return JSON.parse(json) as T;
}
