import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { applyRoleStyleToTts } from "@voxweaver/shared";
import { config } from "../config.js";
import {
  createVoiceFromSample,
  createVoiceModel,
  deleteVoiceModel,
  getVoice,
  listVoices,
  synthesizeTTS,
  updateVoiceModel,
} from "../services/fish.js";
import {
  deleteVoiceRegistryEntry,
  listVoiceRegistry,
  saveVoiceRegistryEntry,
} from "../services/voice-registry.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  limits: { fileSize: config.maxAudioFileSizeMb * 1024 * 1024 },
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
  try {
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

    const files = req.files as Express.Multer.File[];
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

    const fileList = files ?? [];
    for (const file of fileList) {
      const blob = new Blob([await (await import("node:fs/promises")).readFile(file.path)]);
      form.append("voices", blob, file.originalname);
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
      { text: styledText, format: "mp3" }
    );
    res.json({ download_id: result.downloadId, audio_path: result.savedPath, tts_text: styledText });
  } catch (error) {
    next(error);
  }
});