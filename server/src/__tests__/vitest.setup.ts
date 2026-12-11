import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { vi } from "vitest";

vi.mock("dotenv", () => ({ default: { config: () => ({ parsed: {} }) } }));

const root = path.join(os.tmpdir(), `voxweaver-vitest-${process.pid}`);

process.env.VITEST = "true";
process.env.OUTPUT_DIR = path.join(root, "outputs");
process.env.UPLOAD_DIR = path.join(root, "uploads");
process.env.TEMP_DIR = path.join(root, "temp");

for (const dir of [
  process.env.OUTPUT_DIR,
  process.env.UPLOAD_DIR,
  process.env.TEMP_DIR,
  path.join(process.env.OUTPUT_DIR!, "voice-registry"),
  path.join(process.env.OUTPUT_DIR!, "upload-registry"),
  path.join(process.env.OUTPUT_DIR!, "history"),
]) {
  fs.mkdirSync(dir, { recursive: true });
}
