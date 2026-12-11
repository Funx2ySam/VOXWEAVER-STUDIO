import fs from "node:fs/promises";
import path from "node:path";
import msgpack from "msgpack-lite";
import nock from "nock";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { config } from "../../config.js";
import { ensureDirs, writeFileSafe } from "../../storage/filesystem.js";
import { mapWithConcurrency } from "../../utils/concurrency.js";
import { mapAiError, mapDeepSeekError } from "../../utils/errors.js";
import { resolveUploadPath } from "../../services/upload-registry.js";
import { listVoiceRegistry, saveVoiceRegistryEntry } from "../../services/voice-registry.js";
import { studioProjectDir } from "../../services/audio-storage.js";

const FISH = "https://api.fish.audio";

const baseProject = {
  title: "Hardening Test",
  language: "en",
  summary: "s",
  mode: "multi_role" as const,
  roles: [{ role_id: "narrator", role_name: "Narrator", role_type: "narrator" as const }],
  segments: [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "Narrator",
      segment_type: "narration" as const,
      original_text: "Hello",
      optimized_text: "Hello",
      tts_text: "Hello",
      emotion_tags: [],
      fish_params: {},
    },
  ],
};

describe("Step 1 security and contract hardening", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.FISH_API_KEY = "test-fish-key";
    process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
    app = createApp();
    await ensureDirs();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.restore();
  });

  it("P0: batch failure ignores client-supplied audio_path and never leaks local files into ZIP", async () => {
    const secretFile = path.join(config.tempDir, "secret-local-file.txt");
    const secretMarker = "SUPER_SECRET_LOCAL_CONTENT_DO_NOT_LEAK";
    await writeFileSafe(secretFile, secretMarker);

    nock(FISH).post("/v1/tts").reply(402, "quota exceeded");

    const res = await request(app)
      .post("/api/batch/generate")
      .send({
        jobs: [
          {
            file_id: "file_1",
            filename: "one.txt",
            original_text: "Hello",
            voice_binding: { type: "default", label: "Default Fish Voice" },
            fish_params: { text: "Hello", format: "mp3" },
            ai_status: "success",
            tts_status: "pending",
            audio_path: secretFile,
          },
        ],
        fish_params: { format: "mp3" },
      })
      .expect(200);

    expect(res.body.manifest.files[0].tts_status).toBe("failed");
    expect(res.body.manifest.files[0].audio).toBeNull();
    expect(res.body.manifest.files[0].error).toBeTruthy();

    const zipBytes = await fs.readFile(res.body.zip_path);
    expect(zipBytes.includes(Buffer.from(secretMarker))).toBe(false);
  });

  it("P0: batch output preserves requested wav extension in manifest and ZIP", async () => {
    nock(FISH).post("/v1/tts").reply(200, Buffer.from("RIFF-fake-wav"));

    const res = await request(app)
      .post("/api/batch/generate")
      .send({
        jobs: [
          {
            file_id: "file_wav",
            filename: "wav.txt",
            original_text: "Hello",
            voice_binding: { type: "default" },
            fish_params: { text: "Hello", format: "wav" },
            ai_status: "success",
            tts_status: "pending",
          },
        ],
        fish_params: { format: "wav" },
        output_format: "wav",
      })
      .expect(200);

    expect(res.body.manifest.output_format).toBe("wav");
    expect(res.body.manifest.files[0].audio).toBe("file-001/audio.wav");
    const zipBytes = await fs.readFile(res.body.zip_path);
    expect(zipBytes.includes(Buffer.from("file-001/audio.wav"))).toBe(true);
    expect(zipBytes.includes(Buffer.from("file-001/audio.mp3"))).toBe(false);
  });

  it("P0: studio rejects path-traversal project_id and sanitizes role_id", async () => {
    await request(app)
      .post("/api/segments/generate")
      .send({
        project: baseProject,
        role_voice_bindings: { narrator: { type: "default" } },
        default_fish_params: { format: "mp3" },
        mode: "preview",
        project_id: "../escape-dir",
      })
      .expect(400);

    nock(FISH).post("/v1/tts").reply(200, Buffer.from("seg-audio"));

    const evilRole = "../../evil_role";
    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: {
          ...baseProject,
          roles: [{ role_id: evilRole, role_name: "Evil", role_type: "character" }],
          segments: [{ ...baseProject.segments[0], role_id: evilRole }],
        },
        role_voice_bindings: { [evilRole]: { type: "default" } },
        default_fish_params: { format: "mp3" },
        mode: "preview",
      })
      .expect(200);

    const downloadPath = res.body.tasks[0].audio_download_path as string;
    expect(downloadPath).toMatch(/^segments\/001-evil_role-seg_001\.mp3$/);
    const expectedDir = path.join(studioProjectDir(res.body.projectId), "segments");
    expect(path.resolve(res.body.tasks[0].audio_path).startsWith(expectedDir + path.sep)).toBe(true);
  });

  it("P1: studio final mode refuses to publish merged output when a segment fails", async () => {
    nock(FISH).post("/v1/tts").reply(200, Buffer.from("ok-audio"));
    nock(FISH).post("/v1/tts").reply(500, "upstream failure");

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: {
          ...baseProject,
          segments: [
            baseProject.segments[0],
            { ...baseProject.segments[0], segment_id: "seg_002", order: 2, tts_text: "Second" },
          ],
        },
        role_voice_bindings: { narrator: { type: "default" } },
        default_fish_params: { format: "mp3" },
        mode: "final",
      })
      .expect(200);

    expect(res.body.exports).toBeUndefined();
    expect(res.body.merged).toBeUndefined();
    expect(res.body.merge_error).toContain("seg_002");
  });

  it("P1: instant_clone blocks traversal and symlink escape in file_id", async () => {
    await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: {
          type: "instant_clone",
          references: [{ file_id: "../.env", filename: "env", transcript: "hi" }],
        },
      })
      .expect(400);

    const outside = path.join(config.tempDir, "outside-ref.wav");
    await writeFileSafe(outside, Buffer.from("secret"));
    const linkName = "symlink-ref.wav";
    const linkPath = path.join(config.uploadDir, linkName);
    await fs.unlink(linkPath).catch(() => undefined);
    await fs.symlink(outside, linkPath);

    await expect(resolveUploadPath(linkName)).rejects.toThrow();
  });

  it("P1: direct msgpack preserves reference_transcripts[] and returns matching content_type", async () => {
    const sampleFile = path.join(config.tempDir, "msgpack-ref.wav");
    await writeFileSafe(sampleFile, Buffer.from("fake-wav-bytes"));

    const captured: {
      payload?: { references?: Array<{ text?: string }>; reference_id?: unknown };
    } = {};
    nock(FISH)
      .post("/v1/tts", (body) => {
        const buf = Buffer.isBuffer(body)
          ? body
          : typeof body === "string"
            ? Buffer.from(body, "hex")
            : Buffer.from(body as Uint8Array);
        captured.payload = msgpack.decode(buf) as {
          references?: Array<{ text?: string }>;
          reference_id?: unknown;
        };
        return true;
      })
      .reply(200, Buffer.from("cloned-wav"));

    const res = await request(app)
      .post("/api/tts-msgpack")
      .field("text", "Clone me")
      .field("fish_params", JSON.stringify({ format: "wav", reference_id: "stale-id" }))
      .field("reference_transcripts[]", "exact reference transcript")
      .attach("reference_files[]", sampleFile)
      .expect(200);

    expect(res.body.content_type).toBe("audio/wav");
    expect(captured.payload?.references?.[0]?.text).toBe("exact reference transcript");
    expect(captured.payload?.reference_id).toBeUndefined();
  });

  it("P1: untrusted history/voice-registry ids return 400 and untrained persistent_clone returns 400", async () => {
    await request(app).get("/api/history/..%2Fsecret").expect(400);
    await request(app).delete("/api/voices/registry/..%2Fsecret").expect(400);

    await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: {
          type: "persistent_clone",
          model_id: "m1",
          title: "My Clone",
          state: "training",
        },
      })
      .expect(400);
  });

  it("P1: PCM audio generated via /api/tts is downloadable without 404", async () => {
    nock(FISH).post("/v1/tts").reply(200, Buffer.from([0, 1, 2, 3]));

    const tts = await request(app)
      .post("/api/tts")
      .send({
        text: "Raw PCM",
        voice_binding: { type: "default" },
        fish_params: { format: "pcm" },
      })
      .expect(200);

    expect(tts.body.content_type).toBe("audio/pcm");
    await request(app).get(`/api/download/${tts.body.download_id}`).expect(200);
  });

  it("P1: maps AI status codes without returning upstream credentials", () => {
    expect(mapDeepSeekError).toBe(mapAiError);
    const unrelated = mapAiError(new Error("Failed to generate valid output"));
    expect(unrelated.statusCode).toBe(500);

    const rateErr = Object.assign(new Error("Too many requests for upstream-secret"), { status: 429 });
    expect(mapAiError(rateErr)).toMatchObject({
      statusCode: 429,
      message: "AI rate limit exceeded",
      details: undefined,
    });

    const authErr = Object.assign(new Error("Unauthorized"), { status: 401 });
    expect(mapAiError(authErr)).toMatchObject({
      statusCode: 401,
      message: "AI API key is invalid or missing",
    });
  });

  it("P1: mapWithConcurrency clamps invalid limits and voice-registry keeps distinct models per role_id", async () => {
    const out = await mapWithConcurrency([1, 2, 3], 0, async (x) => x * 2);
    expect(out).toEqual([2, 4, 6]);

    await saveVoiceRegistryEntry({
      model_id: "model_project_a",
      title: "Project A Narrator",
      role_id: "narrator",
      source: "studio_lock",
      state: "training",
    });
    await saveVoiceRegistryEntry({
      model_id: "model_project_b",
      title: "Project B Narrator",
      role_id: "narrator",
      source: "studio_lock",
      state: "trained",
    });

    nock(FISH)
      .get("/model/model_project_a")
      .reply(200, { _id: "model_project_a", state: "trained", title: "Project A Narrator" });

    const enriched = await listVoiceRegistry(true);
    const a = enriched.find((e) => e.model_id === "model_project_a");
    const b = enriched.find((e) => e.model_id === "model_project_b");
    expect(a?.state).toBe("trained");
    expect(b?.state).toBe("trained");

    // Verify terminal state was persisted to disk (no Fish call needed on non-enriched read)
    const persisted = await listVoiceRegistry(false);
    expect(persisted.find((e) => e.model_id === "model_project_a")?.state).toBe("trained");
  });
});
