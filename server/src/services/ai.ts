import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import {
  buildPassthroughProject,
  buildReviewSystemPrompt,
  buildSystemPromptForFishModel,
  getModeUserPrompt,
  normalizeAiProject,
  type AiOptimizedProject,
  type AiOptimizeMode,
} from "@voxweaver/shared";
import { config, resolveAllowedFishModel } from "../config.js";
import { AI_JSON_PARSE_ERROR, parseAiJsonContent } from "../utils/deepseek-json.js";
import { AppError, mapAiError } from "../utils/errors.js";
import { resolveEffectiveAiConfig } from "./ai-config.js";
import { loadDeepseekPrompts } from "./prompt-settings.js";

function getClient(baseUrl: string, apiKey: string): OpenAI {
  const hostname = URL.parse(baseUrl)?.hostname;
  if (!apiKey && hostname !== "localhost" && hostname !== "127.0.0.1" && hostname !== "[::1]") {
    throw new AppError("AI API key is not configured (set OPENAI_API_KEY or configure in Settings)", 401);
  }

  return new OpenAI({
    baseURL: baseUrl,
    apiKey: apiKey || "local",
    timeout: config.requestTimeoutMs,
  });
}

async function requestJsonCompletion(
  client: OpenAI,
  messages: ChatCompletionMessageParam[],
  model: string
): Promise<string> {
  const request = { model, messages, stream: false } as const;
  const response = await client.chat.completions.create({
    ...request,
    response_format: { type: "json_object" },
  }).catch((error: unknown) => {
    if (error instanceof OpenAI.APIError && error.status === 400 && /response_format|json_object/i.test(error.message)) {
      return client.chat.completions.create(request);
    }
    throw error;
  });
  const content = response.choices[0]?.message?.content;
  if (!content?.trim()) {
    throw new AppError("AI returned empty content", 500);
  }
  return content;
}

async function completeJsonProject(
  client: OpenAI,
  messages: ChatCompletionMessageParam[],
  model: string,
  options: { optimizeMode?: AiOptimizeMode; sourceText?: string }
): Promise<AiOptimizedProject> {
  const content = await requestJsonCompletion(client, messages, model);

  try {
    return normalizeAiProject(parseAiJsonContent(content), options);
  } catch (firstError) {
    if (!(firstError instanceof AppError) || firstError.message !== AI_JSON_PARSE_ERROR) {
      if (firstError instanceof AppError) throw firstError;
      throw new AppError(
        firstError instanceof Error ? firstError.message : "Failed to normalize AI project",
        500,
        content.slice(0, 500)
      );
    }

    const retryContent = await requestJsonCompletion(client, [
      ...messages,
      { role: "assistant", content },
      {
        role: "user",
        content:
          "Your previous reply was not valid JSON. Return ONLY one valid JSON object for AiOptimizedProject. Do not use markdown fences or commentary. Escape double quotes inside JSON strings correctly.",
      },
    ], model);

    try {
      return normalizeAiProject(parseAiJsonContent(retryContent), options);
    } catch (retryError) {
      if (retryError instanceof AppError) throw retryError;
      throw new AppError(AI_JSON_PARSE_ERROR, 500, {
        preview: retryContent.slice(0, 500),
        cause: retryError instanceof Error ? retryError.message : String(retryError),
      });
    }
  }
}

export async function optimizeText(params: {
  text: string;
  mode: AiOptimizeMode;
  custom_prompt?: string;
  model?: string;
  output_language?: string;
  fish_model?: string;
}): Promise<AiOptimizedProject> {
  const { text, mode, custom_prompt, model, output_language, fish_model } = params;

  if (!text.trim()) {
    throw new AppError("Text cannot be empty", 400);
  }

  if (mode === "none") {
    return buildPassthroughProject(text, output_language ?? "auto");
  }

  const resolvedFishModel = resolveAllowedFishModel(fish_model);
  const promptSettings = await loadDeepseekPrompts();
  const effective = await resolveEffectiveAiConfig();
  const client = getClient(effective.base_url, effective.api_key);
  const selectedModel = model ?? effective.default_model;
  const baseUserPrompt = getModeUserPrompt(mode, text, custom_prompt, promptSettings);
  const userPrompt =
    output_language && output_language !== "auto"
      ? `Target output language: ${output_language}\n\n${baseUserPrompt}`
      : baseUserPrompt;

  try {
    return await completeJsonProject(
      client,
      [
        {
          role: "system",
          content: buildSystemPromptForFishModel(promptSettings, resolvedFishModel),
        },
        { role: "user", content: userPrompt },
      ],
      selectedModel,
      { optimizeMode: mode, sourceText: text }
    );
  } catch (error) {
    throw mapAiError(error);
  }
}

export async function reviewMultiRoleProject(params: {
  original_text: string;
  project: AiOptimizedProject;
  model?: string;
  fish_model?: string;
}): Promise<AiOptimizedProject> {
  const { original_text, project, model, fish_model } = params;
  if (!original_text.trim()) {
    throw new AppError("Original text cannot be empty", 400);
  }

  const resolvedFishModel = resolveAllowedFishModel(fish_model);
  const promptSettings = await loadDeepseekPrompts();
  const effective = await resolveEffectiveAiConfig();
  const client = getClient(effective.base_url, effective.api_key);
  const selectedModel = model ?? effective.default_model;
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
    const reviewed = await completeJsonProject(
      client,
      [
        {
          role: "system",
          content: buildReviewSystemPrompt(promptSettings, resolvedFishModel),
        },
        { role: "user", content: userPrompt },
      ],
      selectedModel,
      { optimizeMode: "multi_role", sourceText: original_text }
    );
    if (!reviewed.warnings?.length) {
      reviewed.warnings = ["AI review completed. No explicit warnings returned."];
    }
    return reviewed;
  } catch (error) {
    throw mapAiError(error);
  }
}
