import { Router } from "express";
import { z } from "zod";
import {
  aiOptimizedProjectSchema,
  fishTTSParamsSchema,
  voiceBindingSchema,
} from "@voxweaver/shared";
import { generateSegments } from "../services/segments.js";

const schema = z.object({
  project: aiOptimizedProjectSchema,
  role_voice_bindings: z.record(voiceBindingSchema),
  default_fish_params: fishTTSParamsSchema,
  mode: z.enum(["preview", "final"]),
  segment_ids: z.array(z.string()).optional(),
  project_id: z.string().optional(),
});

export const segmentsRouter = Router();

segmentsRouter.post("/generate", async (req, res, next) => {
  try {
    const body = schema.parse(req.body);
    const result = await generateSegments(body);
    res.json(result);
  } catch (error) {
    next(error);
  }
});