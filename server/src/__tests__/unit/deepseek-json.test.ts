import { describe, expect, it } from "vitest";
import { parseAiJsonContent, parseDeepseekJsonContent } from "../../utils/deepseek-json.js";

describe("parseAiJsonContent", () => {
  it("supports the legacy parser export", () => {
    expect(parseDeepseekJsonContent).toBe(parseAiJsonContent);
  });
  it("parses plain JSON", () => {
    const parsed = parseDeepseekJsonContent('{"title":"A","segments":[]}');
    expect(parsed).toEqual({ title: "A", segments: [] });
  });

  it("parses JSON wrapped in markdown fences", () => {
    const parsed = parseDeepseekJsonContent('```json\n{"title":"A"}\n```');
    expect(parsed).toEqual({ title: "A" });
  });

  it("extracts JSON object from surrounding text", () => {
    const parsed = parseDeepseekJsonContent('Here is the result:\n{"title":"A"}\nThanks.');
    expect(parsed).toEqual({ title: "A" });
  });
});
