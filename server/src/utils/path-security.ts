import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { AppError } from "./errors.js";

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

const RESERVED_DOWNLOAD_IDS = new Set([
  "history",
  "voice-registry",
  "upload-registry",
  "settings",
]);

export function isSafePathSegment(segment: string): boolean {
  return !!(
    segment &&
    segment !== "." &&
    segment !== ".." &&
    !segment.includes("\0") &&
    !segment.includes("/") &&
    !segment.includes("\\")
  );
}

export function assertSafeId(id: string, label = "id"): void {
  if (!id || !SAFE_ID_RE.test(id) || RESERVED_DOWNLOAD_IDS.has(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
}

export function assertSafePathSegment(segment: string, label = "path segment"): void {
  if (!isSafePathSegment(segment)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
}

/** Resolve relative path and ensure the result stays inside root. */
export function resolveWithinRoot(root: string, ...relativeParts: string[]): string | null {
  if (!relativeParts.every(isSafePathSegment)) return null;
  const resolvedRoot = path.resolve(root);
  const candidate = path.resolve(resolvedRoot, ...relativeParts);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  if (candidate !== resolvedRoot && !candidate.startsWith(prefix)) {
    return null;
  }
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    return null;
  }
  return candidate;
}

function trustedRoots(): string[] {
  return [
    path.resolve(config.tempDir),
    path.resolve(config.uploadDir),
    path.resolve(config.outputDir),
  ];
}

/** Ensure a server-side audio path is under temp, uploads, or outputs. */
export function assertTrustedAudioPath(filePath: string): string {
  const resolved = path.resolve(filePath);
  const allowed = trustedRoots();
  const ok = allowed.some((root) => {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    return resolved === root || resolved.startsWith(prefix);
  });
  if (!ok) {
    throw new AppError("Audio path is not allowed", 400);
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new AppError("Audio file not found", 404);
  }
  return resolved;
}

export function isPathUnderRoot(filePath: string, root: string): boolean {
  const resolved = path.resolve(filePath);
  const resolvedRoot = path.resolve(root);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  return resolved === resolvedRoot || resolved.startsWith(prefix);
}

export function downloadRootsForId(id: string): string[] {
  if (!id || !SAFE_ID_RE.test(id) || RESERVED_DOWNLOAD_IDS.has(id)) {
    return [];
  }
  const roots = [
    path.join(config.tempDir, "ephemeral", id),
    path.join(config.tempDir, "studio", id),
    path.join(config.tempDir, "batch", id),
  ];
  if (/^(audio|studio|batch|merged)_/i.test(id)) {
    roots.push(path.join(config.outputDir, id));
  }
  return roots;
}