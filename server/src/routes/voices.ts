import fs from "node:fs";
import fsPromises from "node:fs/promises";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { applyRoleStyleToTts } from "@voxweaver/shared";
import { config } from "../config.js";
import { newId } from "../storage/filesystem.js";
import { AppError } from "../utils/errors.js";
import { decodeUploadFilename } from "../utils/text-encoding.js";
import {
  createVoiceFromSample,
  createVoiceModel,
  deleteVoiceModel,
  getVoice,
  listVoices,
  synthesizeTTS,
  updateVoiceModel,
} from "../services/fish.js";
import { safeAudioExtension } from "../services/upload-registry.js";
import {
  deleteVoiceRegistryEntry,
  listVoiceRegistry,
  saveVoiceRegistryEntry,
} from "../services/voice-registry.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(config.uploadDir, { recursive: true });
      cb(null, config.uploadDir);
    },
    filename: (_req, file, cb) => {
      const ext = safeAudioExtension(decodeUploadFilename(file.originalname));
      cb(null, `${newId("voice")}${ext}`);
    },
  }),
  limits: {
    fileSize: config.maxAudioFileSizeMb * 1024 * 1024,
    files: config.maxReferenceFiles,
  },
});

export const voicesRouter = Router();

voicesRouter.get("/registry", async (req, res, next) => {
  try {
    const enrich = req.query.enrich === "true";
    const items = await listVoiceRegistry(enrich);
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

voicesRouter.delete("/registry/:entryId", async (req, res, next) => {
  try {
    const ok = await deleteVoiceRegistryEntry(req.params.entryId);
    if (!ok) {
      res.status(404).json({ ok: false, error: "registry_entry_not_found" });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

voicesRouter.get("/", async (req, res, next) => {
  try {
    const query: Record<string, string> = {};
    for (const key of ["self_only", "title", "tags", "language", "page_size", "page_number"]) {
      if (req.query[key]) query[key] = String(req.query[key]);
    }
    const voices = await listVoices(query);
    res.json(voices);
  } catch (error) {
    next(error);
  }
});

const createFromSampleSchema = z.object({
  download_id: z.string().min(1),
  title: z.string().min(1),
  transcript: z.string().min(1),
  description: z.string().optional(),
  role_id: z.string().optional(),
  role_name: z.string().optional(),
  voice_style: z.string().optional(),
  audition_download_id: z.string().optional(),
});

voicesRouter.post("/create-from-sample", async (req, res, next) => {
  try {
    const body = createFromSampleSchema.parse(req.body);
    const result = (await createVoiceFromSample(body)) as { _id?: string; state?: string; title?: string };
    if (result._id) {
      await saveVoiceRegistryEntry({
        model_id: result._id,
        title: body.title,
        role_id: body.role_id,
        role_name: body.role_name,
        voice_style: body.voice_style,
        sample_text: body.transcript,
        audition_download_id: body.audition_download_id ?? body.download_id,
        source: body.role_id ? "studio_lock" : "manual_upload",
        state: result.state,
      });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});

voicesRouter.post("/create", upload.array("voices[]"), async (req, res, next) => {
  const fileList = (req.files as Express.Multer.File[] | undefined) ?? [];
  try {
    if (!fileList.length) {
      throw new AppError("At least one voice sample file is required", 400);
    }

    const form = new FormData();
    form.append("type", "tts");
    form.append("train_mode", "fast");
    form.append("title", String(req.body.title ?? "VoxWeaver Clone"));
    form.append("visibility", String(req.body.visibility ?? "private"));
    if (req.body.description) form.append("description", String(req.body.description));
    if (req.body.enhance_audio_quality)
      form.append("enhance_audio_quality", String(req.body.enhance_audio_quality));
    if (req.body.generate_sample)
      form.append("generate_sample", String(req.body.generate_sample));

    const texts = Array.isArray(req.body.texts)
      ? req.body.texts
      : req.body.texts
        ? [req.body.texts]
        : [];
    const tags = Array.isArray(req.body.tags)
      ? req.body.tags
      : req.body.tags
        ? [req.body.tags]
        : [];

    for (const file of fileList) {
      const originalName = decodeUploadFilename(file.originalname);
      const blob = new Blob([await fsPromises.readFile(file.path)]);
      form.append("voices", blob, originalName);
    }
    for (let i = 0; i < fileList.length; i++) {
      form.append("texts", texts[i] || `Reference transcript for sample ${i + 1}`);
    }
    tags.forEach((t: string) => form.append("tags", t));

    const result = (await createVoiceModel(form)) as { _id?: string; state?: string; title?: string };
    if (result._id) {
      await saveVoiceRegistryEntry({
        model_id: result._id,
        title: String(req.body.title ?? result.title ?? "VoxWeaver Clone"),
        sample_text: texts[0],
        source: "manual_upload",
        state: result.state,
      });
    }
    res.json(result);
  } catch (error) {
    next(error);
  } finally {
    await Promise.all(fileList.map((file) => fsPromises.unlink(file.path).catch(() => undefined)));
  }
});

voicesRouter.get("/:id", async (req, res, next) => {
  try {
    const voice = await getVoice(req.params.id);
    res.json(voice);
  } catch (error) {
    next(error);
  }
});

voicesRouter.patch("/:id", async (req, res, next) => {
  try {
    const result = await updateVoiceModel(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

voicesRouter.delete("/:id", async (req, res, next) => {
  try {
    await deleteVoiceModel(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

const previewSchema = z.object({
  text: z.string().optional(),
  voice_style: z.string().optional(),
  fish_model: z.string().optional(),
});

voicesRouter.post("/:id/preview", async (req, res, next) => {
  try {
    const body = previewSchema.parse(req.body ?? {});
    const rawText = body.text ?? "Hello from VoxWeaver Studio.";
    const styledText = applyRoleStyleToTts(rawText, body.voice_style);
    const result = await synthesizeTTS(
      styledText,
      {
        type: "reference_id",
        reference_id: req.params.id,
      },
      { text: styledText, format: "mp3" },
      undefined,
      { fishModel: body.fish_model }
    );
    res.json({
      download_id: result.downloadId,
      audio_path: result.savedPath,
      tts_text: styledText,
      fish_model: result.fishModel,
    });
  } catch (error) {
    next(error);
  }
});