import express, { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { fishTTSRequestSchema, voiceBindingSchema } from "@voxweaver/shared";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";
import { finalizeReferenceUpload, referenceUploadStorage } from "../utils/reference-upload.js";
import { loadInstantCloneReferences, loadReferenceAudio, synthesizeTTS } from "../services/fish.js";

const upload = multer({
  storage: referenceUploadStorage(),
  limits: {
    fileSize: config.maxAudioFileSizeMb * 1024 * 1024,
    files: config.maxReferenceFiles,
  },
});

const ttsSchema = z.object({
  text: z.string().min(1),
  voice_binding: voiceBindingSchema,
  fish_params: fishTTSRequestSchema.partial().optional(),
  fish_model: z.string().optional(),
});

export const ttsRouter = Router();

ttsRouter.post("/", async (req, res, next) => {
  try {
    const body = ttsSchema.parse(req.body);
    let references;
    if (body.voice_binding.type === "instant_clone") {
      references = await loadInstantCloneReferences(body.voice_binding);
    }
    const result = await synthesizeTTS(
      body.text,
      body.voice_binding,
      { ...body.fish_params, text: body.text },
      references,
      { fishModel: body.fish_model }
    );
    res.json({
      download_id: result.downloadId,
      content_type: `audio/${body.fish_params?.format ?? "mp3"}`,
      fish_model: result.fishModel,
    });
  } catch (error) {
    next(error);
  }
});

export const ttsMsgpackHandler = [
  upload.array("reference_files[]"),
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const text = String(req.body.text ?? "");
      let rawFishParams: unknown = {};
      if (req.body.fish_params) {
        try {
          rawFishParams = JSON.parse(String(req.body.fish_params));
        } catch {
          throw new AppError("Invalid fish_params JSON", 400);
        }
      }
      const fishParams = req.body.fish_params
        ? fishTTSRequestSchema.partial().parse(rawFishParams)
        : {};
      const files = req.files as Express.Multer.File[];
      const rawTranscripts =
        req.body["reference_transcripts[]"] ?? req.body.reference_transcripts;
      const transcripts = Array.isArray(rawTranscripts)
        ? rawTranscripts.map((v) => String(v))
        : rawTranscripts !== undefined && rawTranscripts !== null
          ? [String(rawTranscripts)]
          : [];

      if (!text) throw new AppError("text is required", 400);
      if (!files?.length) throw new AppError("reference_files[] required", 400);

      const registered = await Promise.all(files.map((f) => finalizeReferenceUpload(f)));

      const references = await loadReferenceAudio(
        files.map((f) => f.path),
        transcripts
      );

      const binding = {
        type: "instant_clone" as const,
        references: registered.map((entry, i) => ({
          file_id: entry.file_id,
          filename: entry.filename,
          transcript: transcripts[i] ?? "",
        })),
      };

      const fishModel =
        typeof req.body.fish_model === "string" && req.body.fish_model.trim()
          ? req.body.fish_model.trim()
          : undefined;
      const result = await synthesizeTTS(text, binding, { ...fishParams, text }, references, {
        fishModel,
      });
      res.json({
        download_id: result.downloadId,
        content_type: `audio/${fishParams.format ?? "mp3"}`,
        fish_model: result.fishModel,
      });
    } catch (error) {
      next(error);
    }
  },
] as const;

ttsRouter.post("/msgpack", ...ttsMsgpackHandler);