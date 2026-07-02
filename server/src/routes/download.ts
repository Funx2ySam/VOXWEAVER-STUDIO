import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";

export const downloadRouter = Router();

downloadRouter.get("/:id", (req, res, next) => {
  try {
    const id = req.params.id;
    const dir = path.join(config.outputDir, id);
    if (!fs.existsSync(dir)) {
      throw new AppError("File not found", 404);
    }
    const files = fs.readdirSync(dir);
    const audioFile = files.find((f) => /\.(mp3|wav|opus|zip)$/i.test(f));
    if (!audioFile) throw new AppError("No downloadable file found", 404);
    const filePath = path.join(dir, audioFile);
    res.download(filePath, audioFile);
  } catch (error) {
    next(error);
  }
});

downloadRouter.get("/:id/:folder/:filename", (req, res, next) => {
  try {
    const filePath = path.join(
      config.outputDir,
      req.params.id,
      req.params.folder,
      req.params.filename
    );
    if (!fs.existsSync(filePath)) throw new AppError("File not found", 404);
    res.download(filePath, req.params.filename);
  } catch (error) {
    next(error);
  }
});

downloadRouter.get("/:id/:filename", (req, res, next) => {
  try {
    const filePath = path.join(config.outputDir, req.params.id, req.params.filename);
    if (!fs.existsSync(filePath)) throw new AppError("File not found", 404);
    res.download(filePath, req.params.filename);
  } catch (error) {
    next(error);
  }
});