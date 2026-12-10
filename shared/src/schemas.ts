import { z } from "zod";
import { FISH_MODEL_IDS } from "./fish-models.js";

export const fishModelIdSchema = z.enum(FISH_MODEL_IDS);
export const fishAudioFormatSchema = z.enum(["wav", "pcm", "mp3", "opus"]);
export const fishLatencySchema = z.enum(["low", "normal", "balanced"]);

export const fishProsodySchema = z.object({
  speed: z.number().optional(),
  volume: z.number().optional(),
  normalize_loudness: z.boolean().optional(),
});

export const fishTTSParamsSchema = z.object({
  reference_id: z.union([z.string(), z.array(z.string()), z.null()]).optional(),
  temperature: z.number().min(0).max(1).optional(),
  top_p: z.number().min(0).max(1).optional(),
  prosody: fishProsodySchema.nullable().optional(),
  chunk_length: z.number().min(100).max(300).optional(),
  normalize: z.boolean().optional(),
  format: fishAudioFormatSchema.optional(),
  sample_rate: z.number().nullable().optional(),
  mp3_bitrate: z.union([z.literal(64), z.literal(128), z.literal(192)]).optional(),
  opus_bitrate: z
    .union([
      z.literal(-1000),
      z.literal(24000),
      z.literal(32000),
      z.literal(48000),
      z.literal(64000),
    ])
    .optional(),
  latency: fishLatencySchema.optional(),
  max_new_tokens: z.number().int().positive().optional(),
  repetition_penalty: z.number().optional(),
  min_chunk_length: z.number().min(0).max(100).optional(),
  condition_on_previous_chunks: z.boolean().optional(),
  early_stop_threshold: z.number().min(0).max(1).optional(),
});

export const fishTTSRequestSchema = fishTTSParamsSchema.extend({
  text: z.string().min(1),
});

export const voiceBindingSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("default"), label: z.string().optional() }),
  z.object({
    type: z.literal("reference_id"),
    reference_id: z.string().min(1),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal("instant_clone"),
    references: z.array(
      z.object({
        file_id: z.string(),
        filename: z.string(),
        transcript: z.string(),
      })
    ),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal("persistent_clone"),
    model_id: z.string().min(1),
    title: z.string(),
    state: z.enum(["created", "training", "trained", "failed"]),
    label: z.string().optional(),
  }),
]);

export const aiSegmentSchema = z.object({
  segment_id: z.string(),
  order: z.number().int(),
  role_id: z.string(),
  role_name: z.string(),
  segment_type: z.enum([
    "narration",
    "dialogue",
    "aside",
    "sound_effect",
    "pause",
  ]),
  original_text: z.string(),
  optimized_text: z.string(),
  tts_text: z.string(),
  emotion_tags: z.array(z.string()),
  stage_direction: z.string().optional(),
  pronunciation_notes: z.array(z.string()).optional(),
  pause_after_ms: z.number().int().nonnegative().optional(),
  fish_params: fishTTSParamsSchema.partial(),
});

export const aiRoleSchema = z.object({
  role_id: z.string(),
  role_name: z.string(),
  role_type: z.enum(["narrator", "character", "aside", "system", "unknown"]),
  description: z.string().optional(),
  suggested_voice_style: z.string().optional(),
  suggested_emotion_range: z.array(z.string()).optional(),
  default_fish_params: fishTTSParamsSchema.partial().optional(),
  voice_binding: voiceBindingSchema.nullable().optional(),
});

export const aiOptimizedProjectSchema = z.object({
  title: z.string(),
  language: z.string(),
  summary: z.string(),
  mode: z.enum(["single_voice", "multi_role", "narration", "dialogue", "mixed"]),
  segments: z.array(aiSegmentSchema),
  roles: z.array(aiRoleSchema),
  warnings: z.array(z.string()).optional(),
});

export const aiOptimizeModeSchema = z.enum([
  "none",
  "light",
  "expressive",
  "narration",
  "multi_role",
  "custom",
]);

export const defaultFishParams: z.infer<typeof fishTTSRequestSchema> = {
  text: "",
  temperature: 0.7,
  top_p: 0.7,
  prosody: { speed: 1, volume: 0, normalize_loudness: true },
  chunk_length: 300,
  normalize: true,
  format: "mp3",
  sample_rate: 44100,
  mp3_bitrate: 128,
  latency: "normal",
  max_new_tokens: 1024,
  repetition_penalty: 1.2,
  min_chunk_length: 50,
  condition_on_previous_chunks: true,
  early_stop_threshold: 1,
};