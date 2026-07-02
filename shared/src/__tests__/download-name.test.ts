import { describe, expect, it } from "vitest";
import { buildAudioDownloadName, truncateTextLabel } from "../download-name.js";

describe("download-name", () => {
  it("truncates Chinese text to 20 characters", () => {
    const label = truncateTextLabel("老钟表匠林师傅盯着桌上那只鎏金怀表，齿轮咬合处刻着一行德文。");
    expect(label).toBe("老钟表匠林师傅盯着桌上那只鎏金怀表齿轮咬");
    expect([...label]).toHaveLength(20);
  });

  it("builds timestamped filename", () => {
    const name = buildAudioDownloadName("修好了吗？", "mp3", new Date("2026-07-02T12:55:13"));
    expect(name).toBe("20260702-125513-修好了吗.mp3");
  });

  it("strips style tags from label", () => {
    const name = buildAudioDownloadName("[mysterious, cool, female]修好了吗？", "mp3", new Date("2026-07-02T12:55:13"));
    expect(name).toBe("20260702-125513-修好了吗.mp3");
  });
});