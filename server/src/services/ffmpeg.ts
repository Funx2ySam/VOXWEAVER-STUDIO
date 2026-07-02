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

export async function checkFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

async function generateSilenceFile(pauseMs: number, sampleRate = 44100): Promise<string> {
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
    outPath,
  ]);
  return outPath;
}

export async function mergeAudioFiles(params: {
  audio_paths: string[];
  pauses?: { after_audio_path: string; pause_ms: number }[];
  output_format: "mp3" | "wav" | "opus";
}): Promise<{ mergedPath: string; downloadId: string }> {
  const ffmpegOk = await checkFfmpeg();
  if (!ffmpegOk) {
    throw new AppError("ffmpeg is not installed or not on PATH", 500);
  }

  const { audio_paths, pauses = [], output_format } = params;
  if (!audio_paths.length) {
    throw new AppError("No audio files to merge", 400);
  }

  const pauseMap = new Map(pauses.map((p) => [p.after_audio_path, p.pause_ms]));
  const concatList: string[] = [];

  for (const audioPath of audio_paths) {
    const trustedPath = assertTrustedAudioPath(audioPath);
    concatList.push(trustedPath);
    const pauseMs = pauseMap.get(audioPath) ?? pauseMap.get(trustedPath);
    if (pauseMs && pauseMs > 0) {
      concatList.push(await generateSilenceFile(pauseMs));
    }
  }

  const listFile = path.join(config.tempDir, `${newId("concat")}.txt`);
  const listContent = concatList.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
  await writeFileSafe(listFile, listContent);

  const tempMerged = path.join(config.tempDir, `${newId("concat")}-merged.${output_format}`);

  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-ar",
    "44100",
    "-ac",
    "1",
    tempMerged,
  ]);

  const mergedBuffer = await fs.readFile(tempMerged);
  await fs.unlink(tempMerged).catch(() => undefined);

  const { downloadId, savedPath } = await saveEphemeralAudio(mergedBuffer, output_format);
  return { mergedPath: savedPath, downloadId };
}