import fs from "node:fs/promises";
import path from "node:path";
import nock from "nock";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { config } from "../../config.js";
import { studioProjectDir } from "../../services/audio-storage.js";
import { ensureDirs, writeFileSafe } from "../../storage/filesystem.js";

const FISH = "https://api.fish.audio";
const DEEPSEEK = "https://api.deepseek.com";

const multiRoleProject = {
  title: "Drama Scene",
  language: "en",
  summary: "s",
  mode: "multi_role" as const,
  roles: [
    { role_id: "narrator", role_name: "Narrator", role_type: "narrator" as const },
    { role_id: "hero", role_name: "Hero", role_type: "character" as const },
  ],
  segments: [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "Narrator",
      segment_type: "narration" as const,
      original_text: "Night fell.",
      optimized_text: "Night fell.",
      tts_text: "[calm] Night fell.",
      emotion_tags: ["calm"],
      fish_params: {},
    },
    {
      segment_id: "seg_002",
      order: 2,
      role_id: "hero",
      role_name: "Hero",
      segment_type: "dialogue" as const,
      original_text: "Run now!",
      optimized_text: "Run now!",
      tts_text: "[breathless] Run now!",
      emotion_tags: ["breathless"],
      fish_params: {},
    },
  ],
};

describe("Fish Audio multi-model integration", () => {
  let app: ReturnType<typeof createApp>;
  const originalEnabled = process.env.FISH_ENABLED_MODELS;
  const originalDefault = process.env.FISH_TTS_MODEL;

  beforeAll(async () => {
    process.env.FISH_API_KEY = "test-fish-key";
    process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
    process.env.DEEPSEEK_BASE_URL = DEEPSEEK;
    app = createApp();
    await ensureDirs();
  });

  afterEach(() => {
    nock.cleanAll();
    if (originalEnabled === undefined) delete process.env.FISH_ENABLED_MODELS;
    else process.env.FISH_ENABLED_MODELS = originalEnabled;
    if (originalDefault === undefined) delete process.env.FISH_TTS_MODEL;
    else process.env.FISH_TTS_MODEL = originalDefault;
  });

  afterAll(() => {
    nock.restore();
  });

  it("GET /api/settings exposes enabled Fish models and specs", async () => {
    process.env.FISH_ENABLED_MODELS = "s3-pro-free,drama-3,s2.1-pro-free";
    const res = await request(app).get("/api/settings?skip_health=true").expect(200);
    expect(res.body.fish_models).toEqual(["s3-pro-free", "drama-3", "s2.1-pro-free"]);
    expect(res.body.fish_model_specs).toHaveLength(3);
    expect(res.body.fish_model_specs.find((s: { id: string }) => s.id === "drama-3")?.supportsScopedTags).toBe(true);
  });

  it("rejects unknown or disabled Fish models with 400 to prevent silent fallback to paid models", async () => {
    process.env.FISH_ENABLED_MODELS = "s3-pro-free,s2.1-pro-free";

    await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: { type: "default" },
        fish_model: "s3-pro-fre",
      })
      .expect(400);

    await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: { type: "default" },
        fish_model: "drama-3",
      })
      .expect(400);
  });

  it("routes requested fish_model header per request on /api/tts, /api/tts-msgpack, and /api/batch/generate", async () => {
    nock(FISH, { reqheaders: { model: "drama-3" } })
      .post("/v1/tts")
      .reply(200, Buffer.from("drama-audio"));

    const ttsRes = await request(app)
      .post("/api/tts")
      .send({
        text: "Dramatic line",
        voice_binding: { type: "default" },
        fish_model: "drama-3",
      })
      .expect(200);
    expect(ttsRes.body.fish_model).toBe("drama-3");

    const refFile = path.join(config.tempDir, "multi-model-ref.wav");
    await writeFileSafe(refFile, Buffer.from("ref-wav"));

    nock(FISH, { reqheaders: { model: "s3-pro-free" } })
      .post("/v1/tts")
      .reply(200, Buffer.from("s3-free-audio"));

    const msgpackRes = await request(app)
      .post("/api/tts-msgpack")
      .field("text", "Clone with S3 free")
      .field("fish_model", "s3-pro-free")
      .field("reference_transcripts[]", "hello")
      .attach("reference_files[]", refFile)
      .expect(200);
    expect(msgpackRes.body.fish_model).toBe("s3-pro-free");

    nock(FISH, { reqheaders: { model: "s3-pro" } })
      .post("/v1/tts")
      .reply(200, Buffer.from("batch-s3-pro"));

    const batchRes = await request(app)
      .post("/api/batch/generate")
      .send({
        jobs: [
          {
            file_id: "f1",
            filename: "a.txt",
            original_text: "Batch text",
            voice_binding: { type: "default" },
            fish_params: { text: "Batch text", format: "mp3" },
            ai_status: "success",
            tts_status: "pending",
          },
        ],
        fish_params: { format: "mp3" },
        fish_model: "s3-pro",
      })
      .expect(200);
    expect(batchRes.body.manifest.fish_model).toBe("s3-pro");
  });

  it("Studio supports mixed per-role Fish models in segmented mode", async () => {
    const seenHeaders: string[] = [];
    nock(FISH)
      .post("/v1/tts")
      .times(2)
      .reply(function () {
        const modelHeader = this.req.headers.model;
        seenHeaders.push(Array.isArray(modelHeader) ? modelHeader[0] : String(modelHeader));
        return [200, Buffer.from("seg-audio")];
      });

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: multiRoleProject,
        role_voice_bindings: {
          narrator: { type: "default" },
          hero: { type: "default" },
        },
        default_fish_params: { format: "mp3" },
        mode: "preview",
        fish_model: "s3-pro-free",
        role_fish_models: { hero: "drama-3" },
      })
      .expect(200);

    expect(seenHeaders.sort()).toEqual(["drama-3", "s3-pro-free"]);
    expect(res.body.tasks[0].fish_model).toBe("s3-pro-free");
    expect(res.body.tasks[1].fish_model).toBe("drama-3");
  });

  it("Studio native_dialogue sends single multi-speaker payload and exports without FFmpeg", async () => {
    const captured: { body?: { text?: string; reference_id?: string[] } } = {};
    nock(FISH, { reqheaders: { model: "drama-3" } })
      .post("/v1/tts", (body) => {
        captured.body = body as { text?: string; reference_id?: string[] };
        return true;
      })
      .reply(200, Buffer.from("native-dialogue-mp3"));

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: multiRoleProject,
        role_voice_bindings: {
          narrator: { type: "reference_id", reference_id: "v_narrator" },
          hero: {
            type: "persistent_clone",
            model_id: "v_hero",
            title: "Hero Clone",
            state: "trained",
          },
        },
        default_fish_params: { format: "mp3" },
        mode: "final",
        fish_model: "drama-3",
        synthesis_strategy: "native_dialogue",
      })
      .expect(200);

    expect(res.body.synthesis_strategy).toBe("native_dialogue");
    expect(res.body.fish_model).toBe("drama-3");
    expect(res.body.exports?.merged_mp3).toContain("merged.mp3");
    expect(captured.body?.reference_id).toEqual(["v_narrator", "v_hero"]);
    expect(captured.body?.text).toContain("<|speaker:0|>[calm] Night fell.");
    expect(captured.body?.text).toContain("<|speaker:1|>[breathless] Run now!");

    const mergedBytes = await fs.readFile(path.join(studioProjectDir(res.body.projectId), "merged.mp3"));
    expect(mergedBytes.toString()).toBe("native-dialogue-mp3");
  });

  it("POST /api/ai/optimize injects target Fish model prompt guidance into DeepSeek system prompt", async () => {
    let capturedSystem = "";
    nock(DEEPSEEK)
      .post("/chat/completions", (body: { messages?: Array<{ role: string; content: string }> }) => {
        capturedSystem = body.messages?.find((m) => m.role === "system")?.content ?? "";
        return true;
      })
      .reply(200, {
        choices: [{ message: { content: JSON.stringify(multiRoleProject) } }],
      });

    await request(app)
      .post("/api/ai/optimize")
      .send({
        text: "Night fell. Run now!",
        mode: "expressive",
        fish_model: "drama-3",
      })
      .expect(200);

    expect(capturedSystem).toContain("Target Fish Audio TTS model: drama-3");
    expect(capturedSystem).toContain("<whisper>");
  });
});
