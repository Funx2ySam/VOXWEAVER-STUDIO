# VoxWeaver Studio

VoxWeaver Studio is a local voice production WebUI that combines **Fish Audio** (`s2.1-pro-free`) and **DeepSeek** (`deepseek-v4-flash`) for AI text optimization, multi-role scripting, voice cloning, batch TTS, and ffmpeg audio merging.

## Features

- Single-text workspace with optional DeepSeek optimization
- Batch `.txt` upload with per-file AI optimization and ZIP export
- Multi-role Studio with preview/final generation queues and merged output
- Voice binding: default, `reference_id`, instant clone (MessagePack), persistent clone
- Full Fish `s2.1-pro-free` parameter panel with presets
- Emotion/style bracket cue toolbar for Fish S2 models
- Voice library CRUD and persistent cloning (`train_mode: fast`)
- Project history with filesystem JSON persistence
- Settings page with API health checks
- Reserved stub pages for `/timestamp` and `/live`

## Fish Audio API Key

1. Sign up at [https://fish.audio](https://fish.audio)
2. Open your developer dashboard and create an API key
3. Copy the key into `.env` as `FISH_API_KEY`

## DeepSeek API Key

1. Sign up at [https://platform.deepseek.com](https://platform.deepseek.com)
2. Create an API key in the API keys section
3. Copy the key into `.env` as `DEEPSEEK_API_KEY`

## Environment Configuration

Copy `.env.example` to `.env` and fill in your keys:

```env
FISH_API_KEY=your_fish_audio_key
DEEPSEEK_API_KEY=your_deepseek_key
FISH_BASE_URL=https://api.fish.audio
FISH_TTS_MODEL=s2.1-pro-free
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_DEFAULT_MODEL=deepseek-v4-flash
OUTPUT_DIR=outputs
UPLOAD_DIR=uploads
TEMP_DIR=temp
MAX_TXT_FILE_SIZE_MB=10
MAX_AUDIO_FILE_SIZE_MB=50
MAX_BATCH_FILES=50
MAX_PARALLEL_TTS=2
MAX_PARALLEL_AI=2
PORT=3001
CLIENT_URL=http://localhost:5173
```

API keys are read **only on the server** and must never be placed in client code.

## Install Dependencies

Requirements: Node.js 18+, npm, ffmpeg on PATH.

```bash
npm install
npm run build -w shared
```

## ffmpeg Installation

- **macOS**: `brew install ffmpeg`
- **Ubuntu/Debian**: `sudo apt install ffmpeg`
- **Windows**: download from [https://ffmpeg.org/download.html](https://ffmpeg.org/download.html) and add to PATH

Verify: `ffmpeg -version`

## Start Frontend and Backend

Development (hot reload):

```bash
cp .env.example .env   # then edit with your keys
npm run dev
```

- Frontend: [http://localhost:5173](http://localhost:5173)
- Backend API: [http://localhost:3001/api](http://localhost:3001/api)

Production-style (serve built client from Express):

```bash
npm run build
npm start
```

Open [http://localhost:3001](http://localhost:3001)

## Single-Text Generation Tutorial

1. Open `/` (Workspace)
2. Type text or upload a `.txt` file
3. Choose AI mode (or **No optimization** to pass text through unchanged)
4. Select DeepSeek model (`deepseek-v4-flash` default)
5. Click **AI Optimize** (optional)
6. Edit optimized/TTS text; insert `[happy]`, `[pause]`, etc. from the toolbar
7. Configure voice binding and Fish parameters
8. Click **Preview / Generate Audio**
9. Play audio in the player or download

## Batch TXT Generation Tutorial

1. Open `/batch`
2. Upload multiple `.txt` files
3. Each file is AI-optimized independently (failures are isolated)
4. Edit per-file optimized text
5. Set global voice binding or per-file overrides
6. Click **Batch generate & ZIP**
7. Download `batch-output.zip` containing `manifest.json` and `file-NNN/` folders

## Multi-Role Studio Tutorial

1. Open `/studio`
2. Paste long text and click **AI split roles**
3. Bind a voice per role (default, reference_id, clone)
4. Edit per-segment `tts_text` and `pause_after_ms`
5. Use **Preview queue** for single-segment trials
6. Click **Final queue + merge** to generate all segments and merge with ffmpeg
7. Download `merged.mp3`

## reference_id Usage

1. Find a voice ID in `/voices` (Fish model `_id`)
2. In any workspace, set Voice Binding type to `reference_id`
3. Paste the ID and generate

Example curl (server-side key only):

```bash
curl --request POST \
  --url https://api.fish.audio/v1/tts \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "Content-Type: application/json" \
  --header "model: s2.1-pro-free" \
  --data '{"text":"Hello","reference_id":"YOUR_VOICE_ID","format":"mp3"}'
```

## Instant Clone Tutorial

1. Prepare WAV/MP3/M4A/OPUS reference audio with accurate transcripts
2. Set Voice Binding to **Instant clone**
3. Generate via `/api/tts-msgpack` (UI uses multipart upload)
4. Backend serializes audio with MessagePack — never base64 in JSON

## Persistent Clone Tutorial

1. Open `/voices`
2. Enter a title and upload sample audio files
3. Backend calls Fish `POST /model` with `type: tts`, `train_mode: fast`, `visibility: private`
4. Poll voice state until `trained`
5. Use the returned `_id` as `reference_id` for batch/studio generation

## Fish s2.1-pro-free Parameters

| Parameter | Description | Default |
|-----------|-------------|---------|
| `format` | mp3 / wav / pcm / opus | mp3 |
| `sample_rate` | Format-dependent sample rate | 44100 for mp3 |
| `mp3_bitrate` | 64 / 128 / 192 | 128 |
| `opus_bitrate` | -1000 / 24k–64k | -1000 |
| `latency` | normal / balanced / low | normal |
| `temperature` | Expression variation 0–1 | 0.7 |
| `top_p` | Nucleus sampling 0–1 | 0.7 |
| `prosody.speed` | Speech speed | 1.0 |
| `prosody.volume` | Volume offset | 0 |
| `chunk_length` | Text chunk size 100–300 | 300 |
| `normalize` | Text normalization | true |

Presets in the UI: High-quality narration, Quick preview, Real-time, Long-text stable.

## DeepSeek deepseek-v4-flash

- Default optimization model: `deepseek-v4-flash`
- Optional: `deepseek-v4-pro`
- Uses OpenAI-compatible `POST /chat/completions` with `response_format: json_object`
- Outputs structured `AiOptimizedProject` JSON validated with zod
- `mode: none` bypasses DeepSeek and builds a single-segment passthrough project

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `FISH_API_KEY is not configured` | Add key to `.env`, restart server |
| `DEEPSEEK_API_KEY is not configured` | Add key to `.env`, restart server |
| `ffmpeg is not installed` | Install ffmpeg and verify `ffmpeg -version` |
| Fish 401/402 errors | Check key validity and account balance |
| DeepSeek JSON parse errors | Retry optimization; check model availability |
| Persistent clone not usable | Wait until `state === trained` |
| Batch single file failed | Other files continue; retry failed file |
| Rate limit 429 | Wait and retry; server uses concurrency caps |

## Security and Authorization Notice

- **Never** commit `.env` or expose API keys in client code or built assets
- All Fish and DeepSeek requests go through the Express backend
- Only clone voices you own or are authorized to use
- Persistent clones default to `visibility: private`
- Uploaded files are stored locally under `uploads/` and `outputs/`
- Delete history entries to remove associated metadata records

## Project Structure

```
voxweaver-studio/
  client/     Vite + React + TypeScript UI (light theme)
  server/     Express + TypeScript API
  shared/     Types, zod schemas, pure logic
  outputs/    Generated audio and projects
  uploads/    Uploaded reference audio
  temp/       Temporary merge/silence files
```

## Tests

```bash
npm test
```

Unit tests cover zod schemas, passthrough project builder, voice-binding mapper, segment merge plan, and queue builders. Integration tests mock Fish/DeepSeek HTTP with nock.

## License

Local development tool — use responsibly and comply with Fish Audio and DeepSeek terms of service.