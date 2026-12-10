import { describe, expect, it } from "vitest";
import { buildFishCurl } from "../curl";

describe("buildFishCurl", () => {
  it("escapes single quotes in text and uses provided fish model", () => {
    const cmd = buildFishCurl("It's working!", { format: "wav" }, "voice-123", "drama-3");
    expect(cmd).toContain('--header "model: drama-3"');
    expect(cmd).toContain("It'\\''s working!");
    expect(cmd).toContain('"reference_id": "voice-123"');
  });
});
