import { Router } from "express";
import { z } from "zod";
import { mergeAudioFiles } from "../services/ffmpeg.js";

const mergeSchema = z.object({
  audio_paths: z.array(z.string().min(1)),
  pauses: z
    .array(
      z.object({
        after_audio_path: z.string(),
        pause_ms: z.number().int().nonnegative(),
      })
    )
    .optional(),
  output_format: z.enum(["mp3", "wav", "opus"]),
});

export const audioRouter = Router();

audioRouter.post("/merge", async (req, res, next) => {
  try {
    const body = mergeSchema.parse(req.body);
    const result = await mergeAudioFiles(body);
    res.json(result);
  } catch (error) {
    next(error);
  }
});