import multer from "multer";
import { config } from "../config.js";
import { newId } from "../storage/filesystem.js";
import { registerUpload, safeAudioExtension } from "../services/upload-registry.js";

export function referenceUploadStorage(): multer.StorageEngine {
  return multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => {
      const fileId = newId("upload");
      cb(null, `${fileId}${safeAudioExtension(file.originalname)}`);
    },
  });
}

export async function finalizeReferenceUpload(file: Express.Multer.File): Promise<{
  file_id: string;
  filename: string;
}> {
  const storedFilename = file.filename;
  const fileId = storedFilename.replace(/\.[^.]+$/, "");
  await registerUpload(storedFilename, fileId, file.originalname);
  return { file_id: fileId, filename: file.originalname };
}