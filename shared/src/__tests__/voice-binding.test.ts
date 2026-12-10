import { describe, expect, it } from "vitest";
import {
  applyVoiceBindingToFishRequest,
  resolveVoiceBinding,
} from "../voice-binding.js";

describe("resolveVoiceBinding", () => {
  it("returns json route for default", () => {
    expect(
      resolveVoiceBinding({ type: "default", label: "Default Fish Voice" })
    ).toEqual({ route: "json", requiresTrainedModel: false });
  });

  it("returns json route with reference_id", () => {
    expect(
      resolveVoiceBinding({ type: "reference_id", reference_id: "abc" })
    ).toEqual({
      route: "json",
      reference_id: "abc",
      requiresTrainedModel: false,
    });
  });

  it("returns msgpack route for instant_clone", () => {
    expect(
      resolveVoiceBinding({
        type: "instant_clone",
        references: [{ file_id: "f1", filename: "a.wav", transcript: "hi" }],
      })
    ).toEqual({ route: "msgpack", requiresTrainedModel: false });
  });
});

describe("applyVoiceBindingToFishRequest", () => {
  it("maps reference_id into Fish request", () => {
    const { request, route } = applyVoiceBindingToFishRequest(
      { text: "Hello" },
      { type: "reference_id", reference_id: "voice-1" }
    );
    expect(route).toBe("json");
    expect(request.reference_id).toBe("voice-1");
  });

  it("selects msgpack path for instant_clone and clears stale reference_id", () => {
    const { request, route } = applyVoiceBindingToFishRequest(
      { text: "Hello", reference_id: "stale-voice-id" },
      {
        type: "instant_clone",
        references: [{ file_id: "f1", filename: "a.wav", transcript: "hi" }],
      }
    );
    expect(route).toBe("msgpack");
    expect(request.reference_id).toBeUndefined();
  });
});