import cors from "cors";
import express from "express";
import multer from "multer";
import path from "node:path";
import { ZodError } from "zod";
import { config } from "./config.js";
import { AppError } from "./utils/errors.js";
import { aiRouter } from "./routes/ai.js";
import { ttsRouter, ttsMsgpackHandler } from "./routes/tts.js";
import { segmentsRouter } from "./routes/segments.js";
import { audioRouter } from "./routes/audio.js";
import { batchRouter } from "./routes/batch.js";
import { voicesRouter } from "./routes/voices.js";
import { historyRouter } from "./routes/history.js";
import { settingsRouter } from "./routes/settings.js";
import { downloadRouter } from "./routes/download.js";
import { uploadsRouter } from "./routes/uploads.js";

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.clientUrl }));
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "voxweaver-studio" });
  });

  app.use("/api/ai", aiRouter);
  app.use("/api/tts", ttsRouter);
  app.post("/api/tts-msgpack", ...ttsMsgpackHandler);
  app.use("/api/segments", segmentsRouter);
  app.use("/api/audio", audioRouter);
  app.use("/api/batch", batchRouter);
  app.use("/api/voices", voicesRouter);
  app.use("/api/history", historyRouter);
  app.use("/api/settings", settingsRouter);
  app.use("/api/download", downloadRouter);
  app.use("/api/uploads", uploadsRouter);

  const clientDist = path.join(config.rootDir, "client", "dist");
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(clientDist, "index.html"), (err) => {
      if (err) next();
    });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({
        error: "Validation error",
        details: err.flatten(),
      });
    }
    if (err instanceof multer.MulterError) {
      const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({
        error: err.message,
        details: { code: err.code, field: err.field },
      });
    }
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: err.message,
        details: err.details,
      });
    }
    if (typeof err === "object" && err !== null) {
      const bodyErr = err as { status?: number; statusCode?: number; type?: string; message?: string };
      if (bodyErr.type === "entity.too.large" || bodyErr.status === 413) {
        return res.status(413).json({ error: "Request payload too large" });
      }
      if (bodyErr.type === "entity.parse.failed" || (err instanceof SyntaxError && bodyErr.status === 400)) {
        return res.status(400).json({ error: "Invalid JSON payload" });
      }
    }
    console.error(err);
    res.status(500).json({
      error: "Internal server error",
    });
  });

  return app;
}