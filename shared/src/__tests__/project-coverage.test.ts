import { describe, expect, it } from "vitest";
import { buildProjectCoverageReport } from "../project-coverage.js";
import type { AiOptimizedProject } from "../types.js";

const baseProject: AiOptimizedProject = {
  title: "Test",
  language: "zh-CN",
  summary: "s",
  mode: "multi_role",
  roles: [{ role_id: "narrator", role_name: "Narrator", role_type: "narrator" }],
  segments: [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "Narrator",
      segment_type: "narration",
      original_text: "你好。",
      optimized_text: "你好。",
      tts_text: "你好。",
      emotion_tags: [],
      fish_params: {},
    },
  ],
};

describe("buildProjectCoverageReport", () => {
  it("flags incomplete coverage", () => {
    const original = "你好。这是第二句，可能被遗漏。";
    const report = buildProjectCoverageReport(original, baseProject);
    expect(report.likely_incomplete).toBe(true);
    expect(report.coverage_ratio).toBeLessThan(0.92);
  });

  it("passes when all content is represented", () => {
    const original = "你好。";
    const report = buildProjectCoverageReport(original, baseProject);
    expect(report.likely_incomplete).toBe(false);
    expect(report.coverage_ratio).toBeGreaterThanOrEqual(0.92);
  });
});