import { Router } from "express";
import multer from "multer";
import { config } from "../config.js";
import {
  createVoiceModel,
  deleteVoiceModel,
  getVoice,
  listVoices,
  synthesizeTTS,
  updateVoiceModel,
} from "../services/fish.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  limits: { fileSize: config.maxAudioFileSizeMb * 1024 * 1024 },
});

export const voicesRouter = Router();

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

voicesRouter.get("/:id", async (req, res, next) => {
  try {
    const voice = await getVoice(req.params.id);
    res.json(voice);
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

    const result = await createVoiceModel(form);
    res.json(result);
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

voicesRouter.post("/:id/preview", async (req, res, next) => {
  try {
    const text = String(req.body.text ?? "Hello from VoxWeaver Studio.");
    const result = await synthesizeTTS(text, {
      type: "reference_id",
      reference_id: req.params.id,
    }, { text, format: "mp3" });
    res.json({ download_id: result.downloadId, audio_path: result.savedPath });
  } catch (error) {
    next(error);
  }
});