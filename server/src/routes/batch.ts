import { Router } from "express";
import { z } from "zod";
import {
  fishTTSParamsSchema,
  fishTTSRequestSchema,
  voiceBindingSchema,
  type BatchFileJob,
} from "@voxweaver/shared";
import { generateBatchZip } from "../services/batch.js";

const batchJobSchema = z.object({
  file_id: z.string(),
  filename: z.string(),
  original_text: z.string(),
  optimized_project: z.any().optional(),
  voice_binding: voiceBindingSchema,
  fish_params: fishTTSRequestSchema,
  ai_status: z.enum(["pending", "running", "success", "failed", "skipped"]),
  tts_status: z.enum(["pending", "running", "success", "failed", "skipped"]),
  audio_path: z.string().optional(),
  optimized_text_path: z.string().optional(),
  error: z.string().optional(),
});

const batchSchema = z.object({
  jobs: z.array(batchJobSchema),
  global_voice_binding: voiceBindingSchema.optional(),
  per_file_voice_bindings: z.record(voiceBindingSchema).optional(),
  fish_params: fishTTSParamsSchema,
  generate_mode: z
    .enum(["single_voice_per_file", "multi_role_per_file"])
    .optional(),
  output_format: z.enum(["mp3", "wav", "opus"]).optional(),
});

export const batchRouter = Router();

batchRouter.post("/generate", async (req, res, next) => {
  try {
    const body = batchSchema.parse(req.body);
    const result = await generateBatchZip({
      jobs: body.jobs as BatchFileJob[],
      global_voice_binding: body.global_voice_binding,
      per_file_voice_bindings: body.per_file_voice_bindings,
      fish_params: body.fish_params,
    });
    res.json({
      download_id: result.downloadId,
      zip_path: result.zipPath,
      manifest: result.manifest,
    });
  } catch (error) {
    next(error);
  }
});