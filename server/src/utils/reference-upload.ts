import fs from "node:fs";
import multer from "multer";
import { config } from "../config.js";
import { newId } from "../storage/filesystem.js";
import { registerUpload, safeAudioExtension } from "../services/upload-registry.js";
import { decodeUploadFilename } from "./text-encoding.js";

export function referenceUploadStorage(): multer.StorageEngine {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(config.uploadDir, { recursive: true });
      cb(null, config.uploadDir);
    },
    filename: (_req, file, cb) => {
      const fileId = newId("upload");
      cb(null, `${fileId}${safeAudioExtension(decodeUploadFilename(file.originalname))}`);
    },
  });
}

export async function finalizeReferenceUpload(file: Express.Multer.File): Promise<{
  file_id: string;
  filename: string;
}> {
  const storedFilename = file.filename;
  const fileId = storedFilename.replace(/\.[^.]+$/, "");
  const originalName = decodeUploadFilename(file.originalname);
  await registerUpload(storedFilename, fileId, originalName);
  return { file_id: fileId, filename: originalName };
}