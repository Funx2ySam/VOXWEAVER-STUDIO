import type { AiOptimizedProject } from "./types.js";
import { stripRoleStylePrefix } from "./role-style.js";

function normalizeForCoverage(text: string): string {
  return text
    .replace(/\[[^\]]+\]/g, "")
    .replace(/[\s\u3000，。！？、；：""''（）【】《》…—·,.!?;:'"()\[\]-]/g, "")
    .toLowerCase();
}

export type ProjectCoverageReport = {
  original_char_count: number;
  covered_char_count: number;
  coverage_ratio: number;
  likely_incomplete: boolean;
  segment_count: number;
};

export function buildProjectCoverageReport(
  originalText: string,
  project: AiOptimizedProject
): ProjectCoverageReport {
  const originalNormalized = normalizeForCoverage(originalText);
  const segmentText = project.segments
    .map((segment) => stripRoleStylePrefix(segment.original_text || segment.tts_text))
    .join("");
  const coveredNormalized = normalizeForCoverage(segmentText);

  const original_char_count = originalNormalized.length;
  const covered_char_count = coveredNormalized.length;
  const coverage_ratio =
    original_char_count === 0 ? 1 : Math.min(1, covered_char_count / original_char_count);

  return {
    original_char_count,
    covered_char_count,
    coverage_ratio,
    likely_incomplete: coverage_ratio < 0.92,
    segment_count: project.segments.length,
  };
}