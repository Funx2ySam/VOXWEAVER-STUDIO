import type { FishModelId } from "./fish-models.js";

export type FishAudioFormat = "wav" | "pcm" | "mp3" | "opus";
export type FishLatency = "low" | "normal" | "balanced";

export type FishProsody = {
  speed?: number;
  volume?: number;
  normalize_loudness?: boolean;
};

export type FishReferenceAudio = {
  audio: Buffer | Uint8Array;
  text: string;
};

export type FishTTSParams = {
  reference_id?: string | string[] | null;
  references?: FishReferenceAudio[] | FishReferenceAudio[][] | null;
  temperature?: number;
  top_p?: number;
  prosody?: FishProsody | null;
  chunk_length?: number;
  normalize?: boolean;
  format?: FishAudioFormat;
  sample_rate?: number | null;
  mp3_bitrate?: 64 | 128 | 192;
  opus_bitrate?: -1000 | 24000 | 32000 | 48000 | 64000;
  latency?: FishLatency;
  max_new_tokens?: number;
  repetition_penalty?: number;
  min_chunk_length?: number;
  condition_on_previous_chunks?: boolean;
  early_stop_threshold?: number;
};

export type FishTTSRequest = FishTTSParams & {
  text: string;
};

export type VoiceBinding =
  | { type: "default"; label?: string }
  | { type: "reference_id"; reference_id: string; label?: string }
  | {
      type: "instant_clone";
      references: { file_id: string; filename: string; transcript: string }[];
      label?: string;
    }
  | {
      type: "persistent_clone";
      model_id: string;
      title: string;
      state: "created" | "training" | "trained" | "failed";
      label?: string;
    };

export type AiRole = {
  role_id: string;
  role_name: string;
  role_type: "narrator" | "character" | "aside" | "system" | "unknown";
  description?: string;
  suggested_voice_style?: string;
  suggested_emotion_range?: string[];
  default_fish_params?: Partial<FishTTSRequest>;
  voice_binding?: VoiceBinding | null;
};

export type AiSegment = {
  segment_id: string;
  order: number;
  role_id: string;
  role_name: string;
  segment_type: "narration" | "dialogue" | "aside" | "sound_effect" | "pause";
  original_text: string;
  optimized_text: string;
  tts_text: string;
  emotion_tags: string[];
  stage_direction?: string;
  pronunciation_notes?: string[];
  pause_after_ms?: number;
  fish_params: Partial<FishTTSRequest>;
};

export type AiOptimizedProject = {
  title: string;
  language: string;
  summary: string;
  mode: "single_voice" | "multi_role" | "narration" | "dialogue" | "mixed";
  segments: AiSegment[];
  roles: AiRole[];
  warnings?: string[];
};

export type AiOptimizeMode =
  | "none"
  | "light"
  | "expressive"
  | "narration"
  | "multi_role"
  | "custom";

export type GenerationMode = "preview" | "final";

export type SegmentGenerationTask = {
  task_id: string;
  mode: GenerationMode;
  segment_id: string;
  role_id: string;
  tts_text: string;
  voice_binding: VoiceBinding;
  fish_params: FishTTSRequest;
  fish_model?: FishModelId;
  status: "pending" | "running" | "success" | "failed" | "skipped";
  audio_path?: string;
  error?: string;
};

export type BatchFileJob = {
  file_id: string;
  filename: string;
  original_text: string;
  optimized_project?: AiOptimizedProject;
  voice_binding: VoiceBinding;
  fish_params: FishTTSRequest;
  ai_status: "pending" | "running" | "success" | "failed" | "skipped";
  tts_status: "pending" | "running" | "success" | "failed" | "skipped";
  audio_path?: string;
  optimized_text_path?: string;
  error?: string;
};

export type VoiceRegistryEntry = {
  id: string;
  model_id: string;
  title: string;
  role_id?: string;
  role_name?: string;
  voice_style?: string;
  sample_text?: string;
  audition_download_id?: string;
  source: "studio_lock" | "manual_upload";
  state?: string;
  created_at: string;
};

export type AiConfigPublic = {
  base_url: string;
  default_model: string;
  models: string[];
  has_api_key: boolean;
  api_key_masked: string;
  source: "saved" | "env";
};

export type HistoryItem = {
  id: string;
  created_at: string;
  mode: "single" | "batch" | "studio";
  title: string;
  original_text?: string;
  optimized_project?: AiOptimizedProject;
  fish_params: FishTTSRequest;
  fish_model?: FishModelId;
  ai_model?: string;
  deepseek_model?: string;
  ai_mode?: string;
  voice_bindings: Record<string, VoiceBinding>;
  outputs: {
    audio_files: string[];
    merged_audio?: string;
    zip_file?: string;
    optimized_text?: string;
  };
};

export type ProjectOutputs = {
  optimized_json?: string;
  optimized_txt?: string;
  segment_audio_files?: string[];
  merged_audio?: string;
  zip_file?: string;
  manifest?: string;
};

export type Project = {
  project_id: string;
  title: string;
  mode: "single" | "batch" | "studio";
  created_at: string;
  updated_at: string;
  ai_model?: string;
  deepseek_model: string;
  fish_model: FishModelId;
  ai_mode: string;
  original_text?: string;
  optimized_project?: AiOptimizedProject;
  fish_params: FishTTSRequest;
  voice_bindings: Record<string, VoiceBinding>;
  outputs: ProjectOutputs;
};

export type PauseInsertion = {
  after_segment_id: string;
  pause_ms: number;
  silence_path?: string;
};

export type MergePlanItem =
  | { type: "audio"; path: string; segment_id?: string }
  | { type: "silence"; pause_ms: number; segment_id?: string };