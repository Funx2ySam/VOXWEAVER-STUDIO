import type { FishTTSRequest, VoiceBinding } from "./types.js";

export type FishRequestRoute = "json" | "msgpack";

export type ResolvedVoiceBinding = {
  route: FishRequestRoute;
  reference_id?: string | string[];
  requiresTrainedModel: boolean;
};

export function resolveVoiceBinding(binding: VoiceBinding): ResolvedVoiceBinding {
  switch (binding.type) {
    case "default":
      return { route: "json", requiresTrainedModel: false };
    case "reference_id":
      return {
        route: "json",
        reference_id: binding.reference_id,
        requiresTrainedModel: false,
      };
    case "instant_clone":
      return { route: "msgpack", requiresTrainedModel: false };
    case "persistent_clone":
      return {
        route: "json",
        reference_id: binding.model_id,
        requiresTrainedModel: binding.state !== "trained",
      };
  }
}

export function applyVoiceBindingToFishRequest(
  base: FishTTSRequest,
  binding: VoiceBinding
): { request: FishTTSRequest; route: FishRequestRoute } {
  const resolved = resolveVoiceBinding(binding);
  const request: FishTTSRequest = { ...base };

  if (resolved.reference_id) {
    request.reference_id = resolved.reference_id;
  } else if (binding.type === "default" || binding.type === "instant_clone") {
    delete request.reference_id;
  }

  return { request, route: resolved.route };
}

export function assertVoiceBindingReady(binding: VoiceBinding): void {
  if (binding.type === "persistent_clone" && binding.state !== "trained") {
    throw new Error(
      `Persistent clone "${binding.title}" is not trained yet (state: ${binding.state}).`
    );
  }
}