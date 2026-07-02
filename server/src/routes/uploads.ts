import { Router } from "express";
import multer from "multer";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";
import { finalizeReferenceUpload, referenceUploadStorage } from "../utils/reference-upload.js";

const upload = multer({
  storage: referenceUploadStorage(),
  limits: { fileSize: config.maxAudioFileSizeMb * 1024 * 1024 },
});

export const uploadsRouter = Router();

uploadsRouter.post("/reference", upload.single("file"), async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) throw new AppError("No audio file uploaded", 400);
    const entry = await finalizeReferenceUpload(file);
    res.json(entry);
  } catch (error) {
    next(error);
  }
});