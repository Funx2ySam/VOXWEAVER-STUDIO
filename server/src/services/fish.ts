import fs from "node:fs/promises";
import path from "node:path";
import msgpack from "msgpack-lite";
import {
  applyVoiceBindingToFishRequest,
  assertVoiceBindingReady,
  FISH_MODEL_MAP,
  type FishModelId,
  type FishReferenceAudio,
  type FishTTSRequest,
  type VoiceBinding,
} from "@voxweaver/shared";
import { config, resolveAllowedFishModel } from "../config.js";
import { AppError, mapFishError } from "../utils/errors.js";
import { assertSafePathSegment } from "../utils/path-security.js";
import { saveEphemeralAudio } from "./audio-storage.js";
import { resolveUploadPath } from "./upload-registry.js";

export type FishTTSResult = {
  audio: Buffer;
  savedPath: string;
  downloadId: string;
  fishModel: FishModelId;
};

function requireFishAuthHeader(): Record<string, string> {
  if (!config.fishApiKey) {
    throw new AppError("FISH_API_KEY is not configured", 401);
  }
  return {
    Authorization: `Bearer ${config.fishApiKey}`,
  };
}

function fishHeaders(contentType: string, modelId: FishModelId): Record<string, string> {
  return {
    ...requireFishAuthHeader(),
    "Content-Type": contentType,
    model: modelId,
  };
}

function voiceModelUrl(id: string): string {
  assertSafePathSegment(id, "voice id");
  return `${config.fishBaseUrl}/model/${encodeURIComponent(id)}`;
}

async function fishFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    const cause =
      error instanceof Error && "cause" in error && error.cause instanceof Error
        ? (error.cause as Error & { code?: string }).code || error.cause.message
        : error instanceof Error
          ? error.message
          : String(error);
    throw new AppError(`Failed to reach Fish API (${cause})`, 502);
  }
}

async function callFishTTS(
  body: Buffer | string,
  contentType: string,
  modelId: FishModelId
): Promise<Buffer> {
  const response = await fishFetch(`${config.fishBaseUrl}/v1/tts`, {
    method: "POST",
    headers: fishHeaders(contentType, modelId),
    body: typeof body === "string" ? body : new Uint8Array(body),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  if (!response.ok) {
    const text = await response.text();
    throw mapFishError(response.status, text);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildFishPayload(request: FishTTSRequest): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...request };
  delete payload.references;
  for (const key of Object.keys(payload)) {
    if (payload[key] === undefined) {
      delete payload[key];
    }
  }
  return payload;
}

export async function synthesizeTTS(
  text: string,
  voiceBinding: VoiceBinding,
  fishParams: Partial<FishTTSRequest>,
  references?: FishReferenceAudio[],
  options?: { persist?: boolean; fishModel?: string }
): Promise<FishTTSResult> {
  const modelId = resolveAllowedFishModel(options?.fishModel);

  try {
    assertVoiceBindingReady(voiceBinding);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : "Voice binding is not ready",
      400
    );
  }

  const merged: FishTTSRequest = { ...fishParams, text };
  const { request, route } = applyVoiceBindingToFishRequest(merged, voiceBinding);

  let audio: Buffer;
  if (route === "msgpack") {
    if (!references?.length) {
      throw new AppError("instant_clone requires reference audio files", 400);
    }
    const payload = { ...buildFishPayload(request), references };
    audio = await callFishTTS(msgpack.encode(payload), "application/msgpack", modelId);
  } else {
    audio = await callFishTTS(JSON.stringify(buildFishPayload(request)), "application/json", modelId);
  }

  const ext = request.format ?? "mp3";
  if (options?.persist === false) {
    return { audio, savedPath: "", downloadId: "", fishModel: modelId };
  }
  const { downloadId, savedPath } = await saveEphemeralAudio(audio, ext);
  return { audio, savedPath, downloadId, fishModel: modelId };
}

export async function synthesizeNativeDialogue(params: {
  text: string;
  referenceIds: string[];
  fishParams: Partial<FishTTSRequest>;
  fishModel?: string;
  persist?: boolean;
}): Promise<FishTTSResult> {
  const modelId = resolveAllowedFishModel(params.fishModel);
  const spec = FISH_MODEL_MAP[modelId];
  if (!spec.supportsNativeMultiSpeaker) {
    throw new AppError(`Fish model "${modelId}" does not support native multi-speaker dialogue`, 400);
  }
  if (!params.referenceIds.length) {
    throw new AppError("Native multi-speaker dialogue requires at least one reference_id", 400);
  }

  const request: FishTTSRequest = {
    ...params.fishParams,
    text: params.text,
    reference_id: params.referenceIds,
  };

  const audio = await callFishTTS(
    JSON.stringify(buildFishPayload(request)),
    "application/json",
    modelId
  );

  const ext = request.format ?? "mp3";
  if (params.persist === false) {
    return { audio, savedPath: "", downloadId: "", fishModel: modelId };
  }
  const { downloadId, savedPath } = await saveEphemeralAudio(audio, ext);
  return { audio, savedPath, downloadId, fishModel: modelId };
}

export async function loadInstantCloneReferences(
  binding: VoiceBinding & { type: "instant_clone" }
): Promise<FishReferenceAudio[]> {
  const refs: FishReferenceAudio[] = [];
  for (const ref of binding.references) {
    const filePath = await resolveUploadPath(ref.file_id);
    const audio = await fs.readFile(filePath);
    refs.push({ audio, text: ref.transcript });
  }
  return refs;
}

export async function loadReferenceAudio(
  filePaths: string[],
  transcripts: string[]
): Promise<FishReferenceAudio[]> {
  const { assertTrustedAudioPath } = await import("../utils/path-security.js");
  const refs: FishReferenceAudio[] = [];
  for (let i = 0; i < filePaths.length; i++) {
    const trusted = assertTrustedAudioPath(filePaths[i]);
    const audio = await fs.readFile(trusted);
    refs.push({ audio, text: transcripts[i] ?? "" });
  }
  return refs;
}

export async function listVoices(query: Record<string, string>): Promise<unknown> {
  const params = new URLSearchParams(query);
  const response = await fishFetch(`${config.fishBaseUrl}/model?${params}`, {
    headers: requireFishAuthHeader(),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function getVoice(id: string): Promise<unknown> {
  const response = await fishFetch(voiceModelUrl(id), {
    headers: requireFishAuthHeader(),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function resolveDownloadAudio(
  downloadId: string
): Promise<{ audio: Buffer; filename: string }> {
  const { resolveDownloadFile } = await import("./audio-storage.js");
  const filePath = resolveDownloadFile(downloadId);
  if (!filePath) {
    throw new AppError(`Audio not found for download_id: ${downloadId}`, 404);
  }
  const audio = await fs.readFile(filePath);
  return { audio, filename: path.basename(filePath) };
}

export async function createVoiceFromSample(params: {
  download_id: string;
  title: string;
  transcript: string;
  description?: string;
}): Promise<unknown> {
  const { audio, filename } = await resolveDownloadAudio(params.download_id);
  const form = new FormData();
  form.append("type", "tts");
  form.append("train_mode", "fast");
  form.append("title", params.title);
  form.append("visibility", "private");
  form.append("texts", params.transcript);
  if (params.description) form.append("description", params.description);
  const blob = new Blob([new Uint8Array(audio)]);
  form.append("voices", blob, filename);
  return createVoiceModel(form);
}

export async function createVoiceModel(formData: FormData): Promise<unknown> {
  const response = await fishFetch(`${config.fishBaseUrl}/model`, {
    method: "POST",
    headers: requireFishAuthHeader(),
    body: formData,
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function updateVoiceModel(id: string, body: unknown): Promise<unknown> {
  const response = await fishFetch(voiceModelUrl(id), {
    method: "PATCH",
    headers: {
      ...requireFishAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function deleteVoiceModel(id: string): Promise<void> {
  const response = await fishFetch(voiceModelUrl(id), {
    method: "DELETE",
    headers: requireFishAuthHeader(),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
}

export async function checkFishHealth(): Promise<{ ok: boolean; message: string }> {
  if (!config.fishApiKey) {
    return { ok: false, message: "FISH_API_KEY not configured" };
  }
  try {
    const response = await fetch(`${config.fishBaseUrl}/model?page_size=1`, {
      headers: { Authorization: `Bearer ${config.fishApiKey}` },
      signal: AbortSignal.timeout(config.healthTimeoutMs),
    });
    return {
      ok: response.ok,
      message: response.ok ? "Fish API reachable" : `Fish API error ${response.status}`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Unknown error" };
  }
}