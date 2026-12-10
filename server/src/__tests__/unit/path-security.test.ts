import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDownloadFile } from "../../services/audio-storage.js";
import { config } from "../../config.js";
import { writeFileSafe } from "../../storage/filesystem.js";
import { assertSafePathSegment, resolveWithinRoot } from "../../utils/path-security.js";

describe("path-security", () => {
  it("rejects unsafe path segments", () => {
    expect(() => assertSafePathSegment("..")).toThrow();
    expect(() => assertSafePathSegment("a/b")).toThrow();
  });

  it("resolveWithinRoot blocks traversal", async () => {
    const root = path.join(config.tempDir, "secure-root");
    await fs.mkdir(root, { recursive: true });
    const inside = path.join(root, "inside.txt");
    await writeFileSafe(inside, "ok");
    const outside = path.join(config.tempDir, "outside.txt");
    await writeFileSafe(outside, "no");

    expect(resolveWithinRoot(root, "..", "outside.txt")).toBeNull();
    expect(resolveWithinRoot(root, "inside.txt")).toBe(inside);
  });

  it("resolveDownloadFile blocks reserved ids and traversal", async () => {
    const historyFile = path.join(config.outputDir, "history", "leak.json");
    await writeFileSafe(historyFile, "{}");

    expect(resolveDownloadFile("history", "leak.json")).toBeNull();

    const id = "audio_test-traversal";
    const audioPath = path.join(config.tempDir, "ephemeral", id, "audio.mp3");
    await fs.mkdir(path.dirname(audioPath), { recursive: true });
    await writeFileSafe(audioPath, Buffer.from("x"));
    expect(resolveDownloadFile(id, "..", "history", "leak.json")).toBeNull();
  });

  it("resolveWithinRoot blocks symlink escaping root", async () => {
    const root = path.join(config.tempDir, "symlink-root");
    await fs.mkdir(root, { recursive: true });
    const outside = path.join(config.tempDir, "symlink-outside.txt");
    await writeFileSafe(outside, "secret");
    const linkPath = path.join(root, "escape.txt");
    await fs.unlink(linkPath).catch(() => undefined);
    await fs.symlink(outside, linkPath);

    expect(resolveWithinRoot(root, "escape.txt")).toBeNull();
  });
});