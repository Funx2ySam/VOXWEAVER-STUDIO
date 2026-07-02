import OpenAI from "openai";
import {
  buildPassthroughProject,
  getModeUserPrompt,
  normalizeAiProject,
  type AiOptimizedProject,
  type AiOptimizeMode,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { AppError, mapDeepSeekError } from "../utils/errors.js";

export const DEFAULT_SYSTEM_PROMPT = `You are an expert audio drama editor, audiobook narrator, localization editor, and TTS prompt engineer.

Your job is to transform user text into production-ready TTS segments for Fish Audio S2.1 Pro.

Rules:
1. Output valid JSON only.
2. Do not use Markdown.
3. Keep the user's meaning unchanged.
4. Split long text into natural audio segments.
5. Detect narrator, characters, dialogue, inner monologue, aside, and sound-effect style text.
6. For Fish S2 models, use square bracket cues such as [happy], [sad], [excited], [soft tone], [whispering], [laughing], [sigh], [pause], [long pause], and role style tags like [mysterious, cool, female].
7. Do not use S1-style parenthesis emotion syntax such as (happy).
8. Each segment must include original_text, optimized_text, and tts_text.
9. tts_text must be directly sendable to Fish Audio TTS and should start with [role_style_tags] derived from suggested_voice_style when present.
10. For multi-role text, assign stable role_id values such as narrator, role_hero, role_villain, role_child.
11. Add reasonable pause_after_ms between segments.
12. Provide suggested voice style for each role.
13. Keep each tts_text segment reasonably short for stable TTS.
14. Do not invent plot facts, names, or content not implied by the original text.
15. If text contains explicit speaker names, preserve them as role names.
16. If the user asks for narration, optimize as professional narration.
17. If the user asks for dialogue, optimize as audio drama.
18. If the user asks for short-form video, optimize pacing, emotion, and hooks.
19. Return JSON matching the AiOptimizedProject schema with title, language, summary, mode, roles, segments, warnings.
20. mode must be one of: single_voice, multi_role, narration, dialogue, mixed.
21. Each role must include role_id, role_name, role_type.
22. Each segment must include segment_id, order, role_id, role_name, segment_type, original_text, optimized_text, tts_text, emotion_tags.

Example:
{
  "title": "Sample",
  "language": "zh-CN",
  "summary": "Short summary",
  "mode": "single_voice",
  "roles": [
    {
      "role_id": "narrator",
      "role_name": "Narrator",
      "role_type": "narrator",
      "suggested_voice_style": "neutral"
    }
  ],
  "segments": [
    {
      "segment_id": "seg_001",
      "order": 1,
      "role_id": "narrator",
      "role_name": "Narrator",
      "segment_type": "narration",
      "original_text": "你好。",
      "optimized_text": "你好。",
      "tts_text": "你好。",
      "emotion_tags": [],
      "pause_after_ms": 0
    }
  ],
  "warnings": []
}`;

function getClient(): OpenAI {
  if (!config.deepseekApiKey) {
    throw new AppError("DEEPSEEK_API_KEY is not configured", 401);
  }
  return new OpenAI({
    baseURL: config.deepseekBaseUrl,
    apiKey: config.deepseekApiKey,
  });
}

export async function optimizeText(params: {
  text: string;
  mode: AiOptimizeMode;
  custom_prompt?: string;
  model?: string;
  output_language?: string;
}): Promise<AiOptimizedProject> {
  const { text, mode, custom_prompt, model, output_language } = params;

  if (!text.trim()) {
    throw new AppError("Text cannot be empty", 400);
  }

  if (mode === "none") {
    return buildPassthroughProject(text, output_language ?? "auto");
  }

  const client = getClient();
  const selectedModel = model ?? config.deepseekDefaultModel;
  const userPrompt = getModeUserPrompt(mode, text, custom_prompt);

  try {
    const response = await client.chat.completions.create({
      model: selectedModel,
      messages: [
        { role: "system", content: DEFAULT_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      response_format: { type: "json_object" },
      stream: false,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new AppError("DeepSeek returned empty content", 500);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new AppError("Failed to parse DeepSeek JSON output", 500, content);
    }

    return normalizeAiProject(parsed, { optimizeMode: mode, sourceText: text });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDeepSeekError(error);
  }
}

const REVIEW_SYSTEM_PROMPT = `${DEFAULT_SYSTEM_PROMPT}

Review mode extra rules:
23. You are reviewing an existing multi-role project against the original source text.
24. Find any missing sentences, dialogue lines, narration, or phrases from the original text.
25. Insert missing content as new segments in the correct narrative order.
26. Keep existing segments unless they are exact duplicates.
27. Renumber segment_id and order sequentially after fixes.
28. Preserve stable role_id values; add roles only when new speakers appear.
29. Put missing-content notes in warnings, including what was added.`;

export async function reviewMultiRoleProject(params: {
  original_text: string;
  project: AiOptimizedProject;
  model?: string;
}): Promise<AiOptimizedProject> {
  const { original_text, project, model } = params;
  if (!original_text.trim()) {
    throw new AppError("Original text cannot be empty", 400);
  }

  const client = getClient();
  const selectedModel = model ?? config.deepseekDefaultModel;
  const userPrompt = `Review this multi-role TTS project for completeness against the original text.

Original text:
${original_text}

Current project JSON:
${JSON.stringify(project, null, 2)}

Tasks:
1. Compare the original text with all segment original_text / tts_text combined.
2. Recover any missing or truncated content from the original text.
3. Return a complete corrected AiOptimizedProject JSON with proper order and role assignments.
4. Add warnings describing omissions found and segments added.`;

  try {
    const response = await client.chat.completions.create({
      model: selectedModel,
      messages: [
        { role: "system", content: REVIEW_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      response_format: { type: "json_object" },
      stream: false,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new AppError("DeepSeek returned empty content", 500);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new AppError("Failed to parse DeepSeek JSON output", 500, content);
    }

    const reviewed = normalizeAiProject(parsed, {
      optimizeMode: "multi_role",
      sourceText: original_text,
    });
    if (!reviewed.warnings?.length) {
      reviewed.warnings = ["AI review completed. No explicit warnings returned."];
    }
    return reviewed;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDeepSeekError(error);
  }
}