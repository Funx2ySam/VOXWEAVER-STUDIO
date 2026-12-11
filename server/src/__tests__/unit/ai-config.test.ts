import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildPassthroughProject, DEFAULT_AI_PROMPTS, DEFAULT_DEEPSEEK_PROMPTS } from "@voxweaver/shared";
import nock from "nock";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { config } from "../../config.js";
import { optimizeText, reviewMultiRoleProject } from "../../services/ai.js";
import * as deepseek from "../../services/deepseek.js";
import { invalidateHealthCache } from "../../services/health-cache.js";

const gateway = "https://gateway.example";
const envKey = "environment-key";
const savedKey = "saved-api-key";
const app = createApp();
let outputDir: string;

beforeEach(async () => {
  outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "voxweaver-ai-test-"));
  vi.stubEnv("OUTPUT_DIR", outputDir);
  for (const prefix of ["OPENAI", "DEEPSEEK"]) {
    for (const suffix of ["API_KEY", "BASE_URL", "DEFAULT_MODEL", "MODELS"]) {
      vi.stubEnv(`${prefix}_${suffix}`, "");
    }
  }
  vi.stubEnv("FISH_API_KEY", "");
  nock.disableNetConnect();
  nock.enableNetConnect("127.0.0.1");
  invalidateHealthCache();
});

afterEach(async () => {
  nock.cleanAll();
  nock.enableNetConnect();
  vi.unstubAllEnvs();
  await fs.rm(outputDir, { recursive: true, force: true });
});

describe("AI configuration", () => {
  it("uses OpenAI-compatible defaults and exposes the existing exports as aliases", () => {
    expect(config.aiBaseUrl).toBe("https://api.openai.com/v1");
    expect(config.aiDefaultModel).toBe("gpt-4o-mini");
    expect(config.aiModels).toEqual(["gpt-4o-mini"]);
    expect(DEFAULT_DEEPSEEK_PROMPTS).toBe(DEFAULT_AI_PROMPTS);
    expect(deepseek.optimizeText).toBe(optimizeText);
    expect(deepseek.reviewMultiRoleProject).toBe(reviewMultiRoleProject);
  });

  it("prefers OPENAI variables and falls back to DEEPSEEK variables", () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "legacy-key");
    vi.stubEnv("DEEPSEEK_BASE_URL", "https://api.deepseek.com/");
    vi.stubEnv("DEEPSEEK_DEFAULT_MODEL", "deepseek-v4-flash");
    expect(config.aiModels).toEqual(["deepseek-v4-flash"]);

    vi.stubEnv("DEEPSEEK_MODELS", "deepseek-v4-pro, deepseek-v4-pro, ");
    expect(config.aiApiKey).toBe("legacy-key");
    expect(config.aiBaseUrl).toBe("https://api.deepseek.com");
    expect(config.aiDefaultModel).toBe("deepseek-v4-flash");
    expect(config.aiModels).toEqual(["deepseek-v4-pro", "deepseek-v4-flash"]);

    vi.stubEnv("OPENAI_API_KEY", envKey);
    vi.stubEnv("OPENAI_BASE_URL", `${gateway}/v1///`);
    vi.stubEnv("OPENAI_DEFAULT_MODEL", "default-model");
    vi.stubEnv("OPENAI_MODELS", "extra-model, extra-model, ");
    expect(config.deepseekApiKey).toBe(envKey);
    expect(config.deepseekBaseUrl).toBe(`${gateway}/v1`);
    expect(config.deepseekDefaultModel).toBe("default-model");
    expect(config.aiModels).toEqual(["extra-model", "default-model"]);
  });

  it("saves overrides, masks keys, preserves omitted keys, clears explicit keys, and resets to env", async () => {
    vi.stubEnv("OPENAI_API_KEY", envKey);
    vi.stubEnv("OPENAI_BASE_URL", `${gateway}/v1`);
    const saved = await request(app).put("/api/settings/ai").send({
      base_url: `${gateway}/custom///`,
      api_key: savedKey,
      default_model: "saved-model",
      models: ["other", " other ", ""],
    }).expect(200);
    expect(saved.body.ai_config).toEqual({
      base_url: `${gateway}/custom`,
      default_model: "saved-model",
      models: ["other", "saved-model"],
      has_api_key: true,
      api_key_masked: "sav...-key",
      source: "saved",
    });

    const file = path.join(outputDir, "settings", "ai-config.json");
    expect(JSON.parse(await fs.readFile(file, "utf8"))).toMatchObject({ api_key: savedKey });
    const updated = await request(app).put("/api/settings/ai").send({ default_model: "updated" }).expect(200);
    expect(updated.body.ai_config.api_key_masked).toBe("sav...-key");

    const settings = await request(app).get("/api/settings?skip_health=true").expect(200);
    expect(settings.body.ai_config).toEqual(updated.body.ai_config);
    expect(settings.body.ai_default_model).toBe("updated");
    expect(settings.body.deepseek_default_model).toBe("updated");
    expect(settings.body.ai_models).toEqual(["other", "updated"]);
    expect(settings.body.deepseek_models).toEqual(settings.body.ai_models);
    expect(settings.body.deepseek_prompts).toEqual(settings.body.ai_prompts);
    expect(settings.text).not.toContain(savedKey);
    expect(settings.text).not.toContain(envKey);

    const cleared = await request(app).put("/api/settings/ai").send({ api_key: "" }).expect(200);
    expect(cleared.body.ai_config).toMatchObject({ has_api_key: false, api_key_masked: "" });

    const reset = await request(app).post("/api/settings/ai/reset").expect(200);
    expect(reset.body.ai_config).toMatchObject({
      base_url: `${gateway}/v1`,
      default_model: "gpt-4o-mini",
      has_api_key: true,
      api_key_masked: "env...-key",
      source: "env",
    });
    await expect(fs.stat(file)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects invalid settings and model discovery URLs", async () => {
    await request(app).put("/api/settings/ai").send({ models: [42] }).expect(400);
    await request(app).put("/api/settings/ai").send({ base_url: "file:///some/path" }).expect(400);
    await request(app).post("/api/settings/ai/models").send({ base_url: "not-a-url" }).expect(400);
  });

  it("discovers sorted unique IDs using saved settings or per-request overrides", async () => {
    await request(app).put("/api/settings/ai").send({
      base_url: `${gateway}/saved`,
      api_key: savedKey,
    }).expect(200);
    const saved = nock(gateway, { reqheaders: { authorization: `Bearer ${savedKey}` } })
      .get("/saved/models")
      .reply(200, { data: [{ id: "z" }, { id: "a" }, { id: "z" }, { id: 42 }] });

    await request(app).post("/api/settings/ai/models").expect(200, { models: ["a", "z"] });
    expect(saved.isDone()).toBe(true);

    const override = nock(gateway, { badheaders: ["authorization"] })
      .get("/other/models")
      .reply(200, { models: [{ id: "local-model" }] });
    await request(app).post("/api/settings/ai/models").send({
      base_url: `${gateway}/other///`,
      api_key: "",
    }).expect(200, { models: ["local-model"] });
    expect(override.isDone()).toBe(true);
  });

  it("refreshes both health fields after save and reset", async () => {
    vi.stubEnv("OPENAI_BASE_URL", `${gateway}/env`);
    vi.stubEnv("OPENAI_API_KEY", envKey);
    const envHealth = nock(gateway, { reqheaders: { authorization: `Bearer ${envKey}` } })
      .get("/env/models").reply(200, { data: [] })
      .get("/env/models").reply(401);
    const savedHealth = nock(gateway, { badheaders: ["authorization"] })
      .get("/saved/models").reply(200, { data: [] });

    const initial = await request(app).get("/api/settings").expect(200);
    expect(initial.body.health.ai).toEqual({ ok: true, message: "AI API reachable" });
    expect(initial.body.health.deepseek).toEqual(initial.body.health.ai);
    await request(app).put("/api/settings/ai").send({
      base_url: `${gateway}/saved`,
      api_key: "",
    }).expect(200);
    const saved = await request(app).get("/api/settings").expect(200);
    expect(savedHealth.isDone()).toBe(true);
    expect(saved.body.health.ai).toEqual({ ok: true, message: "AI API reachable" });

    await request(app).post("/api/settings/ai/reset").expect(200);
    const reset = await request(app).get("/api/settings").expect(200);
    expect(reset.body.health.ai).toEqual({ ok: false, message: "AI API error 401" });
    expect(reset.body.health.deepseek).toEqual(reset.body.health.ai);
    expect(envHealth.isDone()).toBe(true);
  });
});

describe("OpenAI-compatible completions", () => {
  const project = { ...buildPassthroughProject("Hello", "en"), title: "Optimized" };
  const completion = { choices: [{ message: { content: JSON.stringify(project) } }] };

  it("retries a JSON-mode HTTP 400 once without response_format using the saved default model", async () => {
    await request(app).put("/api/settings/ai").send({
      base_url: `${gateway}/v1`,
      api_key: savedKey,
      default_model: "saved-model",
    }).expect(200);

    const upstream = nock(gateway, { reqheaders: { authorization: `Bearer ${savedKey}` } })
      .post("/v1/chat/completions", (body) =>
        body.model === "saved-model" && body.stream === false && body.response_format?.type === "json_object"
      )
      .reply(400, { error: { message: "response_format json_object is not supported" } })
      .post("/v1/chat/completions", (body) =>
        body.model === "saved-model" && body.stream === false && !("response_format" in body)
      )
      .reply(200, completion);
    const result = await request(app).post("/api/ai/optimize").send({ text: "Hello", mode: "light" }).expect(200);
    expect(result.body.project.title).toBe("Optimized");
    expect(upstream.isDone()).toBe(true);
  });

  it("requires a key for a remote provider and permits keyless loopback", async () => {
    vi.stubEnv("OPENAI_BASE_URL", `${gateway}/v1`);
    const missing = await request(app).post("/api/ai/optimize").send({ text: "Hello", mode: "light" }).expect(401);
    expect(missing.body.error).toBe("AI API key is not configured (set OPENAI_API_KEY or configure in Settings)");

    vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:11434/v1");
    const upstream = nock("http://127.0.0.1:11434", { reqheaders: { authorization: "Bearer local" } })
      .post("/v1/chat/completions")
      .reply(200, completion);
    await request(app).post("/api/ai/optimize").send({ text: "Hello", mode: "light" }).expect(200);
    expect(upstream.isDone()).toBe(true);
  });
});
