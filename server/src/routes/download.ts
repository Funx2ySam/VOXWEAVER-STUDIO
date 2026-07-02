import { Router } from "express";
import { resolveDownloadFile } from "../services/audio-storage.js";
import { AppError } from "../utils/errors.js";
import { assertSafeId, assertSafePathSegment } from "../utils/path-security.js";
import { resolveDownloadFilename } from "../utils/download-filename.js";

export const downloadRouter = Router();

function sendDownload(
  res: import("express").Response,
  filePath: string,
  fallbackName: string,
  requestedName?: string
) {
  res.download(filePath, resolveDownloadFilename(requestedName, fallbackName));
}

function queryName(req: import("express").Request): string | undefined {
  const name = req.query.name;
  return typeof name === "string" ? name : undefined;
}

function resolveOr404(id: string, ...parts: string[]): string {
  const filePath = resolveDownloadFile(id, ...parts);
  if (!filePath) throw new AppError("File not found", 404);
  return filePath;
}

downloadRouter.get("/:id", (req, res, next) => {
  try {
    assertSafeId(req.params.id);
    const filePath = resolveOr404(req.params.id);
    sendDownload(res, filePath, pathBasename(filePath), queryName(req));
  } catch (error) {
    next(error);
  }
});

downloadRouter.get("/:id/:folder/:filename", (req, res, next) => {
  try {
    assertSafeId(req.params.id);
    assertSafePathSegment(req.params.folder, "folder");
    assertSafePathSegment(req.params.filename, "filename");
    const filePath = resolveOr404(req.params.id, req.params.folder, req.params.filename);
    sendDownload(res, filePath, req.params.filename, queryName(req));
  } catch (error) {
    next(error);
  }
});

downloadRouter.get("/:id/:filename", (req, res, next) => {
  try {
    assertSafeId(req.params.id);
    assertSafePathSegment(req.params.filename, "filename");
    const filePath = resolveOr404(req.params.id, req.params.filename);
    sendDownload(res, filePath, req.params.filename, queryName(req));
  } catch (error) {
    next(error);
  }
});

function pathBasename(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] ?? "audio.mp3";
}