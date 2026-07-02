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
  limits: { fileSize: config.maxAudioFileSizeMb * 1024 * 1024 },
});

const ttsSchema = z.object({
  text: z.string().min(1),
  voice_binding: voiceBindingSchema,
  fish_params: fishTTSRequestSchema.partial().optional(),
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
      references
    );
    res.json({
      download_id: result.downloadId,
      content_type: `audio/${body.fish_params?.format ?? "mp3"}`,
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
      const fishParams = req.body.fish_params
        ? fishTTSRequestSchema.partial().parse(JSON.parse(String(req.body.fish_params)))
        : {};
      const files = req.files as Express.Multer.File[];
      const transcripts = Array.isArray(req.body["reference_transcripts[]"])
        ? (req.body["reference_transcripts[]"] as string[])
        : req.body["reference_transcripts[]"]
          ? [String(req.body["reference_transcripts[]"])]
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

      const result = await synthesizeTTS(text, binding, { ...fishParams, text }, references);
      res.json({
        download_id: result.downloadId,
        content_type: "audio/mp3",
      });
    } catch (error) {
      next(error);
    }
  },
] as const;

ttsRouter.post("/msgpack", ...ttsMsgpackHandler);