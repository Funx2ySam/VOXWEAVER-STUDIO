import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import nock from "nock";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { config } from "../../config.js";
import { ensureDirs } from "../../storage/filesystem.js";

const execFileAsync = promisify(execFile);

const FISH = "https://api.fish.audio";
const DEEPSEEK = "https://api.deepseek.com";

const sampleProject = {
  title: "Test",
  language: "en",
  summary: "s",
  mode: "single_voice",
  roles: [{ role_id: "narrator", role_name: "Narrator", role_type: "narrator" }],
  segments: [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "Narrator",
      segment_type: "narration",
      original_text: "Hello",
      optimized_text: "Hello",
      tts_text: "Hello",
      emotion_tags: [],
      fish_params: {},
    },
  ],
};

describe("API integration", () => {
  let app: ReturnType<typeof createApp>;
  let fixtureWav: string;

  beforeAll(async () => {
    process.env.FISH_API_KEY = "test-fish-key";
    process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
    app = createApp();
    await ensureDirs();
    fixtureWav = path.join(config.tempDir, "fixture.wav");
    await execFileAsync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=0.2",
      "-ar",
      "44100",
      "-ac",
      "1",
      fixtureWav,
    ]);
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => nock.restore());

  it("POST /api/ai/optimize passthrough for mode=none", async () => {
    const res = await request(app)
      .post("/api/ai/optimize")
      .send({ text: "Hello world", mode: "none" })
      .expect(200);
    expect(res.body.project.segments[0].tts_text).toBe("Hello world");
  });

  it("POST /api/ai/optimize with mocked DeepSeek", async () => {
    nock(DEEPSEEK)
      .post("/chat/completions")
      .reply(200, {
        choices: [{ message: { content: JSON.stringify(sampleProject) } }],
      });

    const res = await request(app)
      .post("/api/ai/optimize")
      .send({ text: "Hello", mode: "light", model: "deepseek-v4-flash" })
      .expect(200);
    expect(res.body.project.title).toBe("Test");
  });

  it("POST /api/tts default voice", async () => {
    nock(FISH)
      .post("/v1/tts")
      .reply(200, Buffer.from("fake-mp3-audio"));

    const res = await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: { type: "default", label: "Default Fish Voice" },
        fish_params: { format: "mp3" },
      })
      .expect(200);
    expect(res.body.download_id).toBeTruthy();
  });

  it("POST /api/tts reference_id", async () => {
    nock(FISH)
      .post("/v1/tts")
      .reply(200, Buffer.from("fake-mp3-audio"));

    const res = await request(app)
      .post("/api/tts")
      .send({
        text: "Hello",
        voice_binding: { type: "reference_id", reference_id: "voice-abc" },
        fish_params: { format: "mp3" },
      })
      .expect(200);
    expect(res.body.audio_path).toContain("audio.mp3");
  });

  it("POST /api/tts-msgpack instant_clone returns audio", async () => {
    nock(FISH)
      .post("/v1/tts")
      .reply(200, Buffer.from("cloned-audio"));

    const res = await request(app)
      .post("/api/tts-msgpack")
      .field("text", "Clone me")
      .field("fish_params", JSON.stringify({ format: "mp3" }))
      .field("reference_transcripts[]", "hello sample")
      .attach("reference_files[]", fixtureWav)
      .expect(200);
    expect(res.body.download_id).toBeTruthy();
  });

  it("POST /api/segments/generate preview mode", async () => {
    nock(FISH)
      .post("/v1/tts")
      .times(2)
      .reply(200, Buffer.from("segment-audio"));

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: {
          ...sampleProject,
          segments: [
            sampleProject.segments[0],
            {
              ...sampleProject.segments[0],
              segment_id: "seg_002",
              order: 2,
              tts_text: "World",
            },
          ],
        },
        role_voice_bindings: { narrator: { type: "default", label: "Default Fish Voice" } },
        default_fish_params: { format: "mp3" },
        mode: "preview",
      })
      .expect(200);
    expect(res.body.tasks).toHaveLength(2);
    expect(res.body.tasks[0].status).toBe("success");
    expect(res.body.tasks[0].audio_download_path).toMatch(/^segments\//);

    const segFile = path.join(
      config.outputDir,
      res.body.projectId,
      res.body.tasks[0].audio_download_path
    );
    const segStat = await fs.stat(segFile);
    expect(segStat.size).toBeGreaterThan(0);

    const dl = await request(app)
      .get(`/api/download/${res.body.projectId}/${res.body.tasks[0].audio_download_path}`)
      .expect(200);
    expect(dl.headers["content-disposition"]).toBeTruthy();
  });

  it("POST /api/segments/generate final mode merges with pauses and exports", async () => {
    const wavBuffer = await fs.readFile(fixtureWav);
    nock(FISH)
      .post("/v1/tts")
      .times(2)
      .reply(200, wavBuffer);

    const studioProject = {
      ...sampleProject,
      mode: "multi_role",
      segments: [
        {
          ...sampleProject.segments[0],
          segment_id: "seg_001",
          order: 1,
          pause_after_ms: 200,
        },
        {
          ...sampleProject.segments[0],
          segment_id: "seg_002",
          order: 2,
          tts_text: "World",
          pause_after_ms: 100,
        },
      ],
    };

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: studioProject,
        role_voice_bindings: { narrator: { type: "default", label: "Default Fish Voice" } },
        default_fish_params: { format: "wav" },
        mode: "final",
      })
      .expect(200);

    expect(res.body.projectId).toBeTruthy();
    expect(res.body.merged?.downloadId).toBe(res.body.projectId);
    expect(res.body.exports?.merged_mp3).toContain("merged.mp3");

    const projectDir = path.join(config.outputDir, res.body.projectId);
    const mergedStat = await fs.stat(path.join(projectDir, "merged.mp3"));
    expect(mergedStat.size).toBeGreaterThan(0);
    await fs.stat(path.join(projectDir, "project.json"));
    await fs.stat(path.join(projectDir, "optimized-script.txt"));
    await fs.stat(path.join(projectDir, "segments.csv"));
    await fs.stat(path.join(projectDir, "all-segments.zip"));
  });

  it("POST /api/segments/generate final partial regen merges all segment audios on disk", async () => {
    const wavBuffer = await fs.readFile(fixtureWav);
    nock(FISH).post("/v1/tts").reply(200, wavBuffer);

    const studioProject = {
      ...sampleProject,
      mode: "multi_role",
      segments: [
        { ...sampleProject.segments[0], segment_id: "seg_001", order: 1, pause_after_ms: 100 },
        {
          ...sampleProject.segments[0],
          segment_id: "seg_002",
          order: 2,
          tts_text: "Second",
          pause_after_ms: 0,
        },
      ],
    };

    const first = await request(app)
      .post("/api/segments/generate")
      .send({
        project: studioProject,
        role_voice_bindings: { narrator: { type: "default", label: "Default Fish Voice" } },
        default_fish_params: { format: "wav" },
        mode: "preview",
        segment_ids: ["seg_001"],
      })
      .expect(200);

    nock(FISH).post("/v1/tts").reply(200, wavBuffer);

    const second = await request(app)
      .post("/api/segments/generate")
      .send({
        project: studioProject,
        role_voice_bindings: { narrator: { type: "default", label: "Default Fish Voice" } },
        default_fish_params: { format: "wav" },
        mode: "final",
        segment_ids: ["seg_002"],
        project_id: first.body.projectId,
      })
      .expect(200);

    const merged = path.join(config.outputDir, first.body.projectId, "merged.mp3");
    const mergedStat = await fs.stat(merged);
    expect(mergedStat.size).toBeGreaterThan(0);
    expect(second.body.tasks).toHaveLength(1);
  });

  it("POST /api/tts instant_clone via uploaded file_id references", async () => {
    const uploadedName = `test-ref-${Date.now()}.wav`;
    const uploadedPath = path.join(config.uploadDir, uploadedName);
    await fs.copyFile(fixtureWav, uploadedPath);

    nock(FISH)
      .post("/v1/tts")
      .reply(200, Buffer.from("cloned-json-path"));

    const res = await request(app)
      .post("/api/tts")
      .send({
        text: "Clone via JSON",
        voice_binding: {
          type: "instant_clone",
          references: [{ file_id: uploadedName, filename: "ref.wav", transcript: "hello" }],
        },
        fish_params: { format: "mp3" },
      })
      .expect(200);
    expect(res.body.download_id).toBeTruthy();
  });

  it("POST /api/audio/merge produces merged file", async () => {
    const audio1 = path.join(config.tempDir, "merge1.wav");
    const audio2 = path.join(config.tempDir, "merge2.wav");
    await fs.copyFile(fixtureWav, audio1);
    await fs.copyFile(fixtureWav, audio2);

    const res = await request(app)
      .post("/api/audio/merge")
      .send({ audio_paths: [audio1, audio2], output_format: "mp3" })
      .expect(200);

    const stat = await fs.stat(res.body.mergedPath);
    expect(stat.size).toBeGreaterThan(0);
  });

  it("POST /api/segments/generate instant_clone via uploaded file_id", async () => {
    const uploadedName = `seg-clone-${Date.now()}.wav`;
    await fs.copyFile(fixtureWav, path.join(config.uploadDir, uploadedName));

    nock(FISH).post("/v1/tts").reply(200, Buffer.from("segment-clone-audio"));

    const res = await request(app)
      .post("/api/segments/generate")
      .send({
        project: sampleProject,
        role_voice_bindings: {
          narrator: {
            type: "instant_clone",
            references: [{ file_id: uploadedName, filename: "ref.wav", transcript: "hello" }],
          },
        },
        default_fish_params: { format: "mp3" },
        mode: "preview",
      })
      .expect(200);

    expect(res.body.tasks[0].status).toBe("success");
    expect(res.body.tasks[0].audio_download_path).toBeTruthy();
  });

  it("POST /api/batch/generate instant_clone via uploaded file_id", async () => {
    const uploadedName = `batch-clone-${Date.now()}.wav`;
    await fs.copyFile(fixtureWav, path.join(config.uploadDir, uploadedName));

    nock(FISH).post("/v1/tts").reply(200, Buffer.from("batch-clone-audio"));

    const res = await request(app)
      .post("/api/batch/generate")
      .send({
        jobs: [
          {
            file_id: "file_clone",
            filename: "clone.txt",
            original_text: "Clone text",
            optimized_project: sampleProject,
            voice_binding: {
              type: "instant_clone",
              references: [{ file_id: uploadedName, filename: "ref.wav", transcript: "hi" }],
            },
            fish_params: { text: "Clone text", format: "mp3" },
            ai_status: "success",
            tts_status: "pending",
          },
        ],
        fish_params: { format: "mp3" },
      })
      .expect(200);

    expect(res.body.manifest.files[0].tts_status).toBe("success");
    const stat = await fs.stat(res.body.zip_path);
    expect(stat.size).toBeGreaterThan(0);
  });

  it("POST /api/batch/generate ZIP has spec structure", async () => {
    nock(FISH)
      .post("/v1/tts")
      .reply(200, Buffer.from("batch-audio"));

    const res = await request(app)
      .post("/api/batch/generate")
      .send({
        jobs: [
          {
            file_id: "file_1",
            filename: "one.txt",
            original_text: "One",
            optimized_project: sampleProject,
            voice_binding: { type: "default", label: "Default Fish Voice" },
            fish_params: { text: "One", format: "mp3" },
            ai_status: "success",
            tts_status: "pending",
          },
        ],
        fish_params: { format: "mp3" },
      })
      .expect(200);

    const zipPath = res.body.zip_path;
    expect(zipPath).toContain("batch-output.zip");
    const stat = await fs.stat(zipPath);
    expect(stat.size).toBeGreaterThan(0);
    expect(res.body.manifest.files).toHaveLength(1);
  });

  it("GET /api/voices lists voices", async () => {
    nock(FISH).get("/model").query(true).reply(200, { items: [{ _id: "v1", title: "Test" }] });

    const res = await request(app).get("/api/voices?self_only=true").expect(200);
    expect(res.body.items).toHaveLength(1);
  });

  it("PATCH /api/voices/:id updates metadata", async () => {
    nock(FISH)
      .patch("/model/voice-1")
      .reply(200, { _id: "voice-1", title: "Updated", description: "New desc" });

    const res = await request(app)
      .patch("/api/voices/voice-1")
      .send({ title: "Updated", description: "New desc" })
      .expect(200);
    expect(res.body.title).toBe("Updated");
  });

  it("DELETE /api/voices/:id removes voice", async () => {
    nock(FISH).delete("/model/voice-2").reply(200, {});

    const res = await request(app).delete("/api/voices/voice-2").expect(200);
    expect(res.body.ok).toBe(true);
  });

  it("GET /api/settings returns models", async () => {
    nock(FISH).get("/model").query(true).reply(200, { items: [] });
    nock(DEEPSEEK).get("/models").reply(200, { data: [] });

    const res = await request(app).get("/api/settings").expect(200);
    expect(res.body.fish_model).toBe("s2.1-pro-free");
    expect(res.body.deepseek_default_model).toBe("deepseek-v4-flash");
  });
});