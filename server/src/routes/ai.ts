import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  aiOptimizeModeSchema,
  aiOptimizedProjectSchema,
  buildProjectCoverageReport,
  type BatchFileJob,
  defaultFishParams,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { AppError } from "../utils/errors.js";
import { newId } from "../storage/filesystem.js";
import { optimizeText, reviewMultiRoleProject } from "../services/deepseek.js";
import { decodeTextBuffer, decodeUploadFilename } from "../utils/text-encoding.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxTxtFileSizeMb * 1024 * 1024,
    files: config.maxBatchFiles,
  },
});

const optimizeSchema = z.object({
  text: z.string(),
  mode: aiOptimizeModeSchema,
  custom_prompt: z.string().optional(),
  model: z.string().optional(),
  output_language: z.string().optional(),
  fish_model: z.string().optional(),
});

export const aiRouter = Router();

const reviewSchema = z.object({
  original_text: z.string(),
  project: aiOptimizedProjectSchema,
  model: z.string().optional(),
  fish_model: z.string().optional(),
});

aiRouter.post("/review", async (req, res, next) => {
  try {
    const body = reviewSchema.parse(req.body);
    const before = buildProjectCoverageReport(body.original_text, body.project);
    const project = await reviewMultiRoleProject(body);
    const after = buildProjectCoverageReport(body.original_text, project);
    res.json({ project, coverage: { before, after } });
  } catch (error) {
    next(error);
  }
});

aiRouter.post("/optimize", async (req, res, next) => {
  try {
    const body = optimizeSchema.parse(req.body);
    const project = await optimizeText(body);
    res.json({ project });
  } catch (error) {
    next(error);
  }
});

aiRouter.post("/optimize-files", upload.array("files"), async (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files?.length) throw new AppError("No files uploaded", 400);
    if (files.length > config.maxBatchFiles) {
      throw new AppError(`Maximum ${config.maxBatchFiles} files allowed`, 400);
    }

    const mode = aiOptimizeModeSchema.parse(req.body.mode ?? "light");
    const custom_prompt = req.body.custom_prompt as string | undefined;
    const model = req.body.model as string | undefined;
    const output_language = req.body.output_language as string | undefined;
    const fish_model = req.body.fish_model as string | undefined;

    const jobs: BatchFileJob[] = await mapWithConcurrency(
      files,
      config.maxParallelAi,
      async (file) => {
        const file_id = newId("file");
        const original_text = decodeTextBuffer(file.buffer);
        const job: BatchFileJob = {
          file_id,
          filename: decodeUploadFilename(file.originalname),
          original_text,
          voice_binding: { type: "default", label: "Default Fish Voice" },
          fish_params: { ...defaultFishParams, text: original_text },
          ai_status: "running",
          tts_status: "pending",
        };
        try {
          job.optimized_project = await optimizeText({
            text: original_text,
            mode,
            custom_prompt,
            model,
            output_language,
            fish_model,
          });
          job.ai_status = "success";
        } catch (error) {
          job.ai_status = "failed";
          job.error = error instanceof Error ? error.message : String(error);
        }
        return job;
      }
    );

    res.json({ jobs });
  } catch (error) {
    next(error);
  }
});