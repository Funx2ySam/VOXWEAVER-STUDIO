import { describe, expect, it } from "vitest";
import {
  aiOptimizedProjectSchema,
  fishTTSRequestSchema,
  voiceBindingSchema,
} from "../schemas.js";

describe("fishTTSRequestSchema", () => {
  it("validates a complete Fish TTS request", () => {
    const result = fishTTSRequestSchema.safeParse({
      text: "Hello",
      temperature: 0.7,
      format: "mp3",
      mp3_bitrate: 128,
      latency: "normal",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid temperature", () => {
    const result = fishTTSRequestSchema.safeParse({ text: "Hi", temperature: 2 });
    expect(result.success).toBe(false);
  });
});

describe("voiceBindingSchema", () => {
  it("accepts default binding", () => {
    const result = voiceBindingSchema.safeParse({
      type: "default",
      label: "Default Fish Voice",
    });
    expect(result.success).toBe(true);
  });

  it("accepts localized default binding label", () => {
    const result = voiceBindingSchema.safeParse({
      type: "default",
      label: "默认 Fish 音色",
    });
    expect(result.success).toBe(true);
  });

  it("accepts reference_id binding", () => {
    const result = voiceBindingSchema.safeParse({
      type: "reference_id",
      reference_id: "voice-123",
    });
    expect(result.success).toBe(true);
  });

  it("accepts instant_clone binding", () => {
    const result = voiceBindingSchema.safeParse({
      type: "instant_clone",
      references: [{ file_id: "f1", filename: "a.wav", transcript: "hello" }],
    });
    expect(result.success).toBe(true);
  });
});

describe("aiOptimizedProjectSchema", () => {
  it("validates project structure", () => {
    const result = aiOptimizedProjectSchema.safeParse({
      title: "Test",
      language: "en",
      summary: "s",
      mode: "single_voice",
      roles: [
        {
          role_id: "narrator",
          role_name: "Narrator",
          role_type: "narrator",
        },
      ],
      segments: [
        {
          segment_id: "seg_001",
          order: 1,
          role_id: "narrator",
          role_name: "Narrator",
          segment_type: "narration",
          original_text: "Hi",
          optimized_text: "Hi",
          tts_text: "Hi",
          emotion_tags: [],
          fish_params: {},
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});