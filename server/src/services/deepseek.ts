import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import {
  buildPassthroughProject,
  buildReviewSystemPrompt,
  getModeUserPrompt,
  normalizeAiProject,
  type AiOptimizedProject,
  type AiOptimizeMode,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { parseDeepseekJsonContent } from "../utils/deepseek-json.js";
import { AppError, mapDeepSeekError } from "../utils/errors.js";
import { loadDeepseekPrompts } from "./prompt-settings.js";

function getClient(): OpenAI {
  if (!config.deepseekApiKey) {
    throw new AppError("DEEPSEEK_API_KEY is not configured", 401);
  }
  return new OpenAI({
    baseURL: config.deepseekBaseUrl,
    apiKey: config.deepseekApiKey,
  });
}

async function requestJsonCompletion(
  client: OpenAI,
  messages: ChatCompletionMessageParam[],
  model: string
): Promise<string> {
  const response = await client.chat.completions.create({
    model,
    messages,
    response_format: { type: "json_object" },
    stream: false,
  });
  const content = response.choices[0]?.message?.content;
  if (!content?.trim()) {
    throw new AppError("DeepSeek returned empty content", 500);
  }
  return content;
}

async function completeJsonProject(
  client: OpenAI,
  messages: ChatCompletionMessageParam[],
  model: string,
  options: { optimizeMode?: AiOptimizeMode; sourceText?: string }
): Promise<AiOptimizedProject> {
  let content = await requestJsonCompletion(client, messages, model);

  try {
    return normalizeAiProject(parseDeepseekJsonContent(content), options);
  } catch (firstError) {
    if (!(firstError instanceof AppError) || firstError.message !== "Failed to parse DeepSeek JSON output") {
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
      return normalizeAiProject(parseDeepseekJsonContent(retryContent), options);
    } catch (retryError) {
      if (retryError instanceof AppError) throw retryError;
      throw new AppError("Failed to parse DeepSeek JSON output", 500, {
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
}): Promise<AiOptimizedProject> {
  const { text, mode, custom_prompt, model, output_language } = params;

  if (!text.trim()) {
    throw new AppError("Text cannot be empty", 400);
  }

  if (mode === "none") {
    return buildPassthroughProject(text, output_language ?? "auto");
  }

  const promptSettings = await loadDeepseekPrompts();
  const client = getClient();
  const selectedModel = model ?? config.deepseekDefaultModel;
  const userPrompt = getModeUserPrompt(mode, text, custom_prompt, promptSettings);

  try {
    return await completeJsonProject(
      client,
      [
        { role: "system", content: promptSettings.system_prompt },
        { role: "user", content: userPrompt },
      ],
      selectedModel,
      { optimizeMode: mode, sourceText: text }
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDeepSeekError(error);
  }
}

export async function reviewMultiRoleProject(params: {
  original_text: string;
  project: AiOptimizedProject;
  model?: string;
}): Promise<AiOptimizedProject> {
  const { original_text, project, model } = params;
  if (!original_text.trim()) {
    throw new AppError("Original text cannot be empty", 400);
  }

  const promptSettings = await loadDeepseekPrompts();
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
    const reviewed = await completeJsonProject(
      client,
      [
        { role: "system", content: buildReviewSystemPrompt(promptSettings) },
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
    if (error instanceof AppError) throw error;
    throw mapDeepSeekError(error);
  }
}