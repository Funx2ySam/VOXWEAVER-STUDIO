import { describe, expect, it } from "vitest";
import { buildPassthroughProject } from "../project-builder.js";
import { aiOptimizedProjectSchema } from "../schemas.js";

describe("buildPassthroughProject", () => {
  it("creates single-segment project for mode=none", () => {
    const project = buildPassthroughProject("Hello world");
    expect(project.mode).toBe("single_voice");
    expect(project.segments).toHaveLength(1);
    expect(project.segments[0].tts_text).toBe("Hello world");
    expect(project.segments[0].optimized_text).toBe("Hello world");
    const validated = aiOptimizedProjectSchema.safeParse(project);
    expect(validated.success).toBe(true);
  });
});