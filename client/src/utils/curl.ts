import type { FishTTSRequest } from "@voxweaver/shared";

function escapeSingleQuotes(value: string): string {
  return value.replace(/'/g, "'\\''");
}

export function buildFishCurl(
  text: string,
  fishParams: Partial<FishTTSRequest>,
  referenceId?: string,
  fishModel = "s2.1-pro-free"
): string {
  const payload = {
    text,
    reference_id: referenceId,
    temperature: fishParams.temperature ?? 0.7,
    top_p: fishParams.top_p ?? 0.7,
    prosody: fishParams.prosody ?? { speed: 1, volume: 0, normalize_loudness: true },
    chunk_length: fishParams.chunk_length ?? 300,
    normalize: fishParams.normalize ?? true,
    format: fishParams.format ?? "mp3",
    sample_rate: fishParams.sample_rate ?? 44100,
    mp3_bitrate: fishParams.mp3_bitrate ?? 128,
    latency: fishParams.latency ?? "normal",
    max_new_tokens: fishParams.max_new_tokens ?? 1024,
    repetition_penalty: fishParams.repetition_penalty ?? 1.2,
    min_chunk_length: fishParams.min_chunk_length ?? 50,
    condition_on_previous_chunks: fishParams.condition_on_previous_chunks ?? true,
    early_stop_threshold: fishParams.early_stop_threshold ?? 1,
  };

  return `curl --request POST \\
  --url https://api.fish.audio/v1/tts \\
  --header "Authorization: Bearer <your-fish-api-key-from-server-env>" \\
  --header "Content-Type: application/json" \\
  --header "model: ${fishModel}" \\
  --data '${escapeSingleQuotes(JSON.stringify(payload, null, 2))}'`;
}