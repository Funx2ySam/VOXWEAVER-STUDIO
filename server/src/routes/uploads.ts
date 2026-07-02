import { Router } from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => {
      const fileId = uuidv4();
      cb(null, `${fileId}-${file.originalname}`);
    },
  }),
  limits: { fileSize: config.maxAudioFileSizeMb * 1024 * 1024 },
});

export const uploadsRouter = Router();

uploadsRouter.post("/reference", upload.single("file"), (req, res, next) => {
  try {
    const file = req.file;
    if (!file) throw new AppError("No audio file uploaded", 400);
    res.json({
      file_id: file.filename,
      filename: file.originalname,
      path: file.path,
    });
  } catch (error) {
    next(error);
  }
});