import { Router } from "express";
import { z } from "zod";
import {
  aiOptimizedProjectSchema,
  fishTTSParamsSchema,
  voiceBindingSchema,
} from "@voxweaver/shared";
import { generateSegments } from "../services/segments.js";
import { assertSafeId } from "../utils/path-security.js";

const schema = z.object({
  project: aiOptimizedProjectSchema,
  role_voice_bindings: z.record(voiceBindingSchema),
  default_fish_params: fishTTSParamsSchema,
  mode: z.enum(["preview", "final"]),
  segment_ids: z.array(z.string()).optional(),
  project_id: z.string().optional(),
  fish_model: z.string().optional(),
  role_fish_models: z.record(z.string()).optional(),
  synthesis_strategy: z.enum(["segmented", "native_dialogue"]).optional(),
});

export const segmentsRouter = Router();

segmentsRouter.post("/generate", async (req, res, next) => {
  try {
    const body = schema.parse(req.body);
    if (body.project_id !== undefined) {
      assertSafeId(body.project_id, "project_id");
    }
    const result = await generateSegments(body);
    res.json(result);
  } catch (error) {
    next(error);
  }
});