import { describe, expect, it } from "vitest";
import {
  buildMergePlan,
  buildPausesFromMergePlan,
  buildSegmentGenerationTasks,
  buildSegmentsCsv,
  sortSegments,
} from "../segment-merge.js";
import type { AiOptimizedProject } from "../types.js";
import { defaultFishParams } from "../schemas.js";

const sampleProject: AiOptimizedProject = {
  title: "Drama",
  language: "en",
  summary: "test",
  mode: "multi_role",
  roles: [
    { role_id: "narrator", role_name: "Narrator", role_type: "narrator" },
    { role_id: "hero", role_name: "Hero", role_type: "character" },
  ],
  segments: [
    {
      segment_id: "seg_002",
      order: 2,
      role_id: "hero",
      role_name: "Hero",
      segment_type: "dialogue",
      original_text: "Hi",
      optimized_text: "[happy] Hi",
      tts_text: "[happy] Hi",
      emotion_tags: ["happy"],
      pause_after_ms: 500,
      fish_params: {},
    },
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "Narrator",
      segment_type: "narration",
      original_text: "Once",
      optimized_text: "Once",
      tts_text: "Once",
      emotion_tags: [],
      pause_after_ms: 300,
      fish_params: {},
    },
  ],
};

describe("sortSegments", () => {
  it("sorts by order ascending", () => {
    const sorted = sortSegments(sampleProject.segments);
    expect(sorted.map((s) => s.segment_id)).toEqual(["seg_001", "seg_002"]);
  });
});

describe("buildMergePlan", () => {
  it("inserts pause silence after segments", () => {
    const plan = buildMergePlan(sampleProject.segments, {
      seg_001: "/a/1.mp3",
      seg_002: "/a/2.mp3",
    });
    expect(plan).toEqual([
      { type: "audio", path: "/a/1.mp3", segment_id: "seg_001" },
      { type: "silence", pause_ms: 300, segment_id: "seg_001" },
      { type: "audio", path: "/a/2.mp3", segment_id: "seg_002" },
      { type: "silence", pause_ms: 500, segment_id: "seg_002" },
    ]);
  });
});

describe("buildPausesFromMergePlan", () => {
  it("maps each silence to its immediately preceding audio", () => {
    const plan = buildMergePlan(sampleProject.segments, {
      seg_001: "/a/1.mp3",
      seg_002: "/a/2.mp3",
    });
    const pauses = buildPausesFromMergePlan(plan);
    expect(pauses).toEqual([
      { after_audio_path: "/a/1.mp3", pause_ms: 300 },
      { after_audio_path: "/a/2.mp3", pause_ms: 500 },
    ]);
  });
});

describe("buildSegmentGenerationTasks", () => {
  it("builds preview queue tasks per segment", () => {
    const tasks = buildSegmentGenerationTasks(
      sampleProject,
      { hero: { type: "reference_id", reference_id: "hero-voice" } },
      defaultFishParams,
      "preview"
    );
    expect(tasks).toHaveLength(2);
    expect(tasks[0].mode).toBe("preview");
    expect(tasks[0].segment_id).toBe("seg_001");
    expect(tasks[1].voice_binding).toEqual({
      type: "reference_id",
      reference_id: "hero-voice",
    });
  });

  it("applies role style tags to segment tts_text", () => {
    const tasks = buildSegmentGenerationTasks(
      {
        ...sampleProject,
        roles: [
          {
            role_id: "hero",
            role_name: "Hero",
            role_type: "character",
            suggested_voice_style: "mysterious, cool, female",
          },
        ],
        segments: [
          {
            ...sampleProject.segments[0],
            role_id: "hero",
            tts_text: "修好了吗？",
          },
        ],
      },
      {},
      defaultFishParams,
      "preview"
    );
    expect(tasks[0].tts_text).toBe("[mysterious, cool, female]修好了吗？");
  });

  it("filters by segment_ids for final queue", () => {
    const tasks = buildSegmentGenerationTasks(
      sampleProject,
      {},
      defaultFishParams,
      "final",
      ["seg_002"]
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0].segment_id).toBe("seg_002");
  });
});

describe("buildSegmentsCsv", () => {
  it("escapes quotes and commas using RFC 4180 doubled quotes", () => {
    const csv = buildSegmentsCsv([
      {
        ...sampleProject.segments[0],
        order: 1,
        role_name: 'Alice, "The Lead"',
        tts_text: 'She said "hello, world"',
      },
    ]);
    const lines = csv.split("\n");
    expect(lines[1]).toContain('"Alice, ""The Lead"""');
    expect(lines[1]).toContain('"She said ""hello, world"""');
    expect(lines[1]).not.toContain('\\"');
  });
});