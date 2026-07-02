import fs from "node:fs/promises";
import path from "node:path";
import msgpack from "msgpack-lite";
import {
  applyVoiceBindingToFishRequest,
  assertVoiceBindingReady,
  type FishReferenceAudio,
  type FishTTSRequest,
  type VoiceBinding,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { AppError, mapFishError } from "../utils/errors.js";
import { newId, outputPath, writeFileSafe } from "../storage/filesystem.js";

export type FishTTSResult = {
  audio: Buffer;
  savedPath: string;
  downloadId: string;
};

function fishHeaders(contentType: string): Record<string, string> {
  if (!config.fishApiKey) {
    throw new AppError("FISH_API_KEY is not configured", 401);
  }
  return {
    Authorization: `Bearer ${config.fishApiKey}`,
    "Content-Type": contentType,
    model: config.fishTtsModel,
  };
}

async function callFishTTS(body: Buffer | string, contentType: string): Promise<Buffer> {
  const response = await fetch(`${config.fishBaseUrl}/v1/tts`, {
    method: "POST",
    headers: fishHeaders(contentType),
    body: typeof body === "string" ? body : new Uint8Array(body),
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
  return payload;
}

export async function synthesizeTTS(
  text: string,
  voiceBinding: VoiceBinding,
  fishParams: Partial<FishTTSRequest>,
  references?: FishReferenceAudio[]
): Promise<FishTTSResult> {
  assertVoiceBindingReady(voiceBinding);

  const merged: FishTTSRequest = { ...fishParams, text };
  const { request, route } = applyVoiceBindingToFishRequest(merged, voiceBinding);

  let audio: Buffer;
  if (route === "msgpack") {
    if (!references?.length) {
      throw new AppError("instant_clone requires reference audio files", 400);
    }
    const payload = { ...buildFishPayload(request), references };
    audio = await callFishTTS(msgpack.encode(payload), "application/msgpack");
  } else {
    audio = await callFishTTS(JSON.stringify(buildFishPayload(request)), "application/json");
  }

  const downloadId = newId("audio");
  const ext = request.format ?? "mp3";
  const savedPath = outputPath(downloadId, `audio.${ext}`);
  await writeFileSafe(savedPath, audio);

  return { audio, savedPath, downloadId };
}

export async function loadInstantCloneReferences(
  binding: VoiceBinding & { type: "instant_clone" }
): Promise<FishReferenceAudio[]> {
  const refs: FishReferenceAudio[] = [];
  for (const ref of binding.references) {
    const direct = path.join(config.uploadDir, ref.file_id);
    let filePath = direct;
    if (!(await fileExists(direct))) {
      const entries = await fs.readdir(config.uploadDir);
      const match = entries.find((e) => e === ref.file_id || e.endsWith(ref.filename) || e.includes(ref.file_id));
      if (!match) {
        throw new AppError(`Reference audio not found for file_id: ${ref.file_id}`, 400);
      }
      filePath = path.join(config.uploadDir, match);
    }
    const audio = await fs.readFile(filePath);
    refs.push({ audio, text: ref.transcript });
  }
  return refs;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function loadReferenceAudio(
  filePaths: string[],
  transcripts: string[]
): Promise<FishReferenceAudio[]> {
  const refs: FishReferenceAudio[] = [];
  for (let i = 0; i < filePaths.length; i++) {
    const audio = await fs.readFile(filePaths[i]);
    refs.push({ audio, text: transcripts[i] ?? "" });
  }
  return refs;
}

export async function listVoices(query: Record<string, string>): Promise<unknown> {
  const params = new URLSearchParams(query);
  const response = await fetch(`${config.fishBaseUrl}/model?${params}`, {
    headers: { Authorization: `Bearer ${config.fishApiKey}` },
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function getVoice(id: string): Promise<unknown> {
  const response = await fetch(`${config.fishBaseUrl}/model/${id}`, {
    headers: { Authorization: `Bearer ${config.fishApiKey}` },
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function createVoiceModel(formData: FormData): Promise<unknown> {
  const response = await fetch(`${config.fishBaseUrl}/model`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.fishApiKey}`,
    },
    body: formData,
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function updateVoiceModel(id: string, body: unknown): Promise<unknown> {
  const response = await fetch(`${config.fishBaseUrl}/model/${id}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${config.fishApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw mapFishError(response.status, await response.text());
  }
  return response.json();
}

export async function deleteVoiceModel(id: string): Promise<void> {
  const response = await fetch(`${config.fishBaseUrl}/model/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${config.fishApiKey}` },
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
    });
    return {
      ok: response.ok,
      message: response.ok ? "Fish API reachable" : `Fish API error ${response.status}`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Unknown error" };
  }
}