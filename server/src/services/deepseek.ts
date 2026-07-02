import OpenAI from "openai";
import {
  aiOptimizedProjectSchema,
  buildPassthroughProject,
  getModeUserPrompt,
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
6. For Fish S2 models, use square bracket cues such as [happy], [sad], [excited], [soft tone], [whispering], [laughing], [sigh], [pause], [long pause].
7. Do not use S1-style parenthesis emotion syntax such as (happy).
8. Each segment must include original_text, optimized_text, and tts_text.
9. tts_text must be directly sendable to Fish Audio TTS.
10. For multi-role text, assign stable role_id values such as narrator, role_hero, role_villain, role_child.
11. Add reasonable pause_after_ms between segments.
12. Provide suggested voice style for each role.
13. Keep each tts_text segment reasonably short for stable TTS.
14. Do not invent plot facts, names, or content not implied by the original text.
15. If text contains explicit speaker names, preserve them as role names.
16. If the user asks for narration, optimize as professional narration.
17. If the user asks for dialogue, optimize as audio drama.
18. If the user asks for short-form video, optimize pacing, emotion, and hooks.
19. Return JSON matching the AiOptimizedProject schema with title, language, summary, mode, roles, segments, warnings.`;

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

    const validated = aiOptimizedProjectSchema.safeParse(parsed);
    if (!validated.success) {
      throw new AppError("DeepSeek output schema mismatch", 500, validated.error.flatten());
    }

    return validated.data;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDeepSeekError(error);
  }
}