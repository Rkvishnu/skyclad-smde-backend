import { describe, expect, it } from "vitest";
import { extractJsonObject, parseJsonWithBoundaryRecovery } from "./json";

describe("json recovery", () => {
  it("extracts JSON from surrounding markdown noise", () => {
    const raw = '```json\n{"a":1,"b":"x"}\n```';
    expect(extractJsonObject(raw)).toBe('{"a":1,"b":"x"}');
  });

  it("parses the outermost JSON object", () => {
    const parsed = parseJsonWithBoundaryRecovery<{ ok: boolean }>("prefix {\"ok\":true} suffix");
    expect(parsed.ok).toBe(true);
  });
});
