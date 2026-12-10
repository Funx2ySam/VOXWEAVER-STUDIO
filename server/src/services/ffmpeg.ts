import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";
import { assertTrustedAudioPath } from "../utils/path-security.js";
import { newId, writeFileSafe } from "../storage/filesystem.js";
import { saveEphemeralAudio } from "./audio-storage.js";

const execFileAsync = promisify(execFile);

export type MergeSequenceItem =
  | { type: "audio"; path: string }
  | { type: "silence"; pause_ms: number };

export async function checkFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

async function generateSilenceFile(pauseMs: number, sampleRate: number): Promise<string> {
  const silenceId = newId("silence");
  const outPath = path.join(config.tempDir, `${silenceId}.wav`);
  const durationSec = (pauseMs / 1000).toFixed(3);
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `anullsrc=r=${sampleRate}:cl=mono`,
    "-t",
    durationSec,
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
  return outPath;
}

async function normalizeToWav(inputPath: string, sampleRate: number): Promise<string> {
  const outPath = path.join(config.tempDir, `${newId("norm")}.wav`);
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-ar",
    String(sampleRate),
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
  return outPath;
}

export async function mergeAudioFiles(params: {
  audio_paths?: string[];
  pauses?: { after_audio_path: string; pause_ms: number }[];
  items?: MergeSequenceItem[];
  output_format: "mp3" | "wav" | "opus";
  persist?: boolean;
}): Promise<{ mergedPath: string; downloadId: string; audioBuffer: Buffer }> {
  const ffmpegOk = await checkFfmpeg();
  if (!ffmpegOk) {
    throw new AppError("ffmpeg is not installed or not on PATH", 500);
  }

  const { audio_paths = [], pauses = [], items, output_format, persist = true } = params;
  const sequence: MergeSequenceItem[] = [];

  if (items?.length) {
    sequence.push(...items);
  } else {
    if (!audio_paths.length) {
      throw new AppError("No audio files to merge", 400);
    }
    const pauseTotals = new Map<string, number>();
    for (const p of pauses) {
      if (p.pause_ms > 0) {
        pauseTotals.set(p.after_audio_path, (pauseTotals.get(p.after_audio_path) ?? 0) + p.pause_ms);
      }
    }
    for (const audioPath of audio_paths) {
      const trustedPath = assertTrustedAudioPath(audioPath);
      sequence.push({ type: "audio", path: trustedPath });
      const pauseMs = pauseTotals.get(audioPath) ?? pauseTotals.get(trustedPath) ?? 0;
      if (pauseMs > 0) {
        sequence.push({ type: "silence", pause_ms: pauseMs });
      }
    }
  }

  if (!sequence.some((item) => item.type === "audio")) {
    throw new AppError("No audio files to merge", 400);
  }

  // Opus encoders require 8/12/16/24/48 kHz (44.1 kHz is unsupported).
  const targetSampleRate = output_format === "opus" ? 48000 : 44100;
  const tempFiles: string[] = [];

  try {
    const concatList: string[] = [];
    for (const item of sequence) {
      if (item.type === "audio") {
        const trustedPath = assertTrustedAudioPath(item.path);
        const normalizedWav = await normalizeToWav(trustedPath, targetSampleRate);
        tempFiles.push(normalizedWav);
        concatList.push(normalizedWav);
      } else if (item.pause_ms > 0) {
        const silenceWav = await generateSilenceFile(item.pause_ms, targetSampleRate);
        tempFiles.push(silenceWav);
        concatList.push(silenceWav);
      }
    }

    const listFile = path.join(config.tempDir, `${newId("concat")}.txt`);
    tempFiles.push(listFile);
    const listContent = concatList.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
    await writeFileSafe(listFile, listContent);

    const tempMerged = path.join(config.tempDir, `${newId("concat")}-merged.${output_format}`);
    tempFiles.push(tempMerged);

    const encodeArgs =
      output_format === "opus"
        ? ["-c:a", "libopus", "-ar", "48000", "-ac", "1"]
        : ["-ar", String(targetSampleRate), "-ac", "1"];

    await execFileAsync("ffmpeg", [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      ...encodeArgs,
      tempMerged,
    ]);

    const mergedBuffer = await fs.readFile(tempMerged);
    if (!persist) {
      return { mergedPath: "", downloadId: "", audioBuffer: mergedBuffer };
    }
    const { downloadId, savedPath } = await saveEphemeralAudio(mergedBuffer, output_format);
    return { mergedPath: savedPath, downloadId, audioBuffer: mergedBuffer };
  } finally {
    await Promise.all(tempFiles.map((file) => fs.unlink(file).catch(() => undefined)));
  }
}