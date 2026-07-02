import { describe, expect, it } from "vitest";
import { applyRoleStyleToTts, formatRoleStylePrefix, stripRoleStylePrefix } from "../role-style.js";

describe("role-style", () => {
  it("formats comma-separated style into one bracket tag", () => {
    expect(formatRoleStylePrefix("mysterious, cool, female")).toBe("[mysterious, cool, female]");
  });

  it("prepends style to dialogue for TTS", () => {
    expect(applyRoleStyleToTts("修好了吗？", "mysterious, cool, female")).toBe(
      "[mysterious, cool, female]修好了吗？"
    );
  });

  it("does not duplicate existing style prefix", () => {
    expect(applyRoleStyleToTts("[mysterious, cool, female]修好了吗？", "mysterious, cool, female")).toBe(
      "[mysterious, cool, female]修好了吗？"
    );
  });

  it("strips style prefix for clone transcript", () => {
    expect(stripRoleStylePrefix("[mysterious, cool, female]修好了吗？")).toBe("修好了吗？");
  });
});