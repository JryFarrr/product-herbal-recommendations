import { describe, it, expect } from "vitest";
import { parseOllamaLine } from "./ollama-stream";

describe("parseOllamaLine", () => {
  it("extracts message.content from a valid NDJSON line", () => {
    expect(parseOllamaLine('{"message":{"role":"assistant","content":"halo"},"done":false}')).toBe("halo");
  });

  it("returns empty string for a blank line", () => {
    expect(parseOllamaLine("")).toBe("");
    expect(parseOllamaLine("   ")).toBe("");
  });

  it("returns empty string for malformed JSON instead of throwing", () => {
    expect(parseOllamaLine("not json")).toBe("");
  });

  it("returns empty string when message.content is missing", () => {
    expect(parseOllamaLine('{"done":true,"total_duration":123}')).toBe("");
  });
});
