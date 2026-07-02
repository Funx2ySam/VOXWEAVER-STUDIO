你是资深全栈工程师。请基于 Fish Audio 官方 API + DeepSeek API，为我从零搭建一个本地可运行、结构清晰、参数完整、支持 AI 文本优化、角色拆分、多音色克隆、批量语音生成和音频合并的 WebUI 项目。

# 项目名称

项目英文名：VoxWeaver Studio
包名：voxweaver-studio

# 总目标

构建一个语音生产 WebUI，用于：

1. 输入一段文字或上传 `.txt` 文本
2. 可选择是否调用 DeepSeek 对文本进行 AI 优化
3. AI 优化后输出“适合 TTS 的优化语音文本”
4. 调用 Fish Audio `s2.1-pro-free` 生成音频
5. 支持默认音色、已有 `reference_id` 音色、临时参考音频克隆、持久化声音克隆
6. 支持多个 `.txt` 文件批量上传、分别 AI 优化、分别生成音频
7. 支持批量下载原始优化文本、单段音频、完整合并音频和 ZIP
8. 支持一段文本被 AI 拆成旁白、角色 A、角色 B、角色 C 等多角色片段
9. 每个角色都能绑定不同音色
10. 每个音色都支持先试听生成，再克隆批量生成
11. 最终把多段、多角色、多音色音频按顺序合并为一个完整音频文件

核心流程：

```txt
输入文本 / 上传 txt
→ 可选 DeepSeek AI 优化
→ AI 拆分为旁白 / 角色 / 段落
→ 用户编辑优化文本和角色音色
→ 每段先试听
→ 选择 reference_id 或克隆音色
→ Fish s2.1-pro-free 逐段生成
→ ffmpeg 合并音频
→ 下载单段音频 / 完整音频 / 文本 / ZIP
```

# 必须阅读并遵守的官方文档

## Fish Audio

- https://docs.fish.audio/developer-guide/models-pricing/models-overview
- https://docs.fish.audio/overview/capabilities
- https://fish.audio/blog/s2-1-pro-free-api/
- https://docs.fish.audio/api-reference/introduction
- https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech
- https://api.fish.audio/openapi.json
- https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech-stream-with-timestamps
- https://docs.fish.audio/api-reference/endpoint/websocket/tts-live
- https://docs.fish.audio/features/text-to-speech
- https://docs.fish.audio/developer-guide/core-features/emotions
- https://docs.fish.audio/features/voice-cloning
- https://docs.fish.audio/features/manage-voices
- https://docs.fish.audio/api-reference/endpoint/model/create-model
- https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits

## DeepSeek

- https://api-docs.deepseek.com/
- https://api-docs.deepseek.com/guides/json_mode
- https://api-docs.deepseek.com/api/create-chat-completion

注意：

- Fish TTS 必须默认使用 `s2.1-pro-free`
- DeepSeek AI 优化模型必须默认使用 `deepseek-v4-flash`
- DeepSeek 模型需要可选，至少支持：
  - `deepseek-v4-flash`
  - `deepseek-v4-pro`
- 不要默认使用即将弃用的 `deepseek-chat` 或 `deepseek-reasoner`
- Fish 文档部分示例可能仍写 `s2-pro`，本项目必须改成 `s2.1-pro-free`
- Fish API Key 和 DeepSeek API Key 只能存在服务端，禁止暴露到浏览器端

# 技术栈

必须使用：

- 前端：Vite + React + TypeScript
- 后端：Express + Node.js + TypeScript
- UI：仅亮色主题，禁止暗色模式
- 状态管理：React state 或 Zustand
- 参数校验：zod
- 上传处理：multer
- 压缩下载：archiver 或 adm-zip
- 音频处理：ffmpeg / fluent-ffmpeg
- 持久化：本地文件系统 + JSON metadata；后续可升级 SQLite
- API 请求：fetch 或 axios
- DeepSeek 调用：OpenAI compatible SDK 或 fetch

项目结构建议：

```txt
voxweaver-studio/
  client/
    src/
      pages/
      components/
      stores/
      types/
      utils/
  server/
    src/
      routes/
      services/
      schemas/
      workers/
      utils/
      storage/
  shared/
    types/
  outputs/
  uploads/
  temp/
  README.md
  .env.example
  package.json
```

# API 配置

## 环境变量

`.env` / `.env.local`：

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
```

# Fish Audio 调用要求

## Fish 基础配置

- Base URL：`https://api.fish.audio`
- TTS endpoint：`POST /v1/tts`
- Timestamp streaming endpoint：`POST /v1/tts/stream/with-timestamp`
- WebSocket live endpoint：`wss://api.fish.audio/v1/tts/live`
- 鉴权 header：

```http
Authorization: Bearer <FISH_API_KEY>
```

- 模型 header：

```http
model: s2.1-pro-free
```

- JSON 请求 header：

```http
Content-Type: application/json
```

- 含参考音频二进制克隆请求：

```http
Content-Type: application/msgpack
```

## Fish s2.1-pro-free 参数必须尽量完整支持

请实现完整的 `FishTTSRequest` 类型和 UI 控件。

```ts
export type FishAudioFormat = "wav" | "pcm" | "mp3" | "opus";

export type FishLatency = "low" | "normal" | "balanced";

export type FishProsody = {
  speed?: number;
  volume?: number;
  normalize_loudness?: boolean;
};

export type FishReferenceAudio = {
  audio: Buffer | Uint8Array;
  text: string;
};

export type FishTTSRequest = {
  text: string;

  /**
   * 单音色：string
   * 多音色 / 多角色：string[]
   * 不使用音色：null 或 undefined
   */
  reference_id?: string | string[] | null;

  /**
   * 临时参考音频克隆：
   * 单音色：ReferenceAudio[]
   * 多音色：ReferenceAudio[][]
   */
  references?: FishReferenceAudio[] | FishReferenceAudio[][] | null;

  /**
   * 控制表达变化。
   * 范围：0 到 1
   * 默认：0.7
   */
  temperature?: number;

  /**
   * nucleus sampling 多样性控制。
   * 范围：0 到 1
   * 默认：0.7
   */
  top_p?: number;

  /**
   * 韵律控制。
   */
  prosody?: FishProsody | null;

  /**
   * 文本处理分块大小。
   * 范围：100 到 300
   * 默认：300
   */
  chunk_length?: number;

  /**
   * 文本归一化。
   * 默认：true
   */
  normalize?: boolean;

  /**
   * 输出格式。
   * 可选：wav / pcm / mp3 / opus
   * 默认：mp3
   */
  format?: FishAudioFormat;

  /**
   * 采样率。
   * null 时按格式默认。
   * WAV / PCM：8000 / 16000 / 24000 / 32000 / 44100
   * MP3：32000 / 44100
   * Opus：48000
   */
  sample_rate?: number | null;

  /**
   * MP3 bitrate，format=mp3 时有效。
   * 可选：64 / 128 / 192
   * 默认：128
   */
  mp3_bitrate?: 64 | 128 | 192;

  /**
   * Opus bitrate，format=opus 时有效。
   * 可选：-1000 / 24000 / 32000 / 48000 / 64000
   * 默认：-1000
   */
  opus_bitrate?: -1000 | 24000 | 32000 | 48000 | 64000;

  /**
   * 延迟和质量权衡。
   * normal：最佳质量
   * balanced：降低延迟
   * low：最低延迟
   * 默认：normal
   */
  latency?: FishLatency;

  /**
   * 每个文本 chunk 最大生成音频 token。
   * 默认：1024
   */
  max_new_tokens?: number;

  /**
   * 重复惩罚。
   * 默认：1.2
   * 大于 1.0 可减少重复音频模式。
   */
  repetition_penalty?: number;

  /**
   * 拆分到新 chunk 前的最小字符数。
   * 范围：0 到 100
   * 默认：50
   */
  min_chunk_length?: number;

  /**
   * 是否使用前文音频作为上下文，提升长文本一致性。
   * 默认：true
   */
  condition_on_previous_chunks?: boolean;

  /**
   * 批处理 early stop 阈值。
   * 范围：0 到 1
   * 默认：1
   */
  early_stop_threshold?: number;
};
```

## Fish 请求示例

必须在代码中提供可复制 curl，注意模型必须是 `s2.1-pro-free`：

```bash
curl --request POST \
  --url https://api.fish.audio/v1/tts \
  --header "Authorization: Bearer $FISH_API_KEY" \
  --header "Content-Type: application/json" \
  --header "model: s2.1-pro-free" \
  --data '{
    "text": "[happy][soft tone] Hello, welcome to VoxWeaver Studio.",
    "reference_id": "optional-voice-model-id",
    "temperature": 0.7,
    "top_p": 0.7,
    "prosody": {
      "speed": 1,
      "volume": 0,
      "normalize_loudness": true
    },
    "chunk_length": 300,
    "normalize": true,
    "format": "mp3",
    "sample_rate": 44100,
    "mp3_bitrate": 128,
    "latency": "normal",
    "max_new_tokens": 1024,
    "repetition_penalty": 1.2,
    "min_chunk_length": 50,
    "condition_on_previous_chunks": true,
    "early_stop_threshold": 1
  }'
```

# DeepSeek 调用要求

## DeepSeek 基础配置

- Base URL：`https://api.deepseek.com`
- Chat endpoint：`POST /chat/completions`
- 默认模型：`deepseek-v4-flash`
- 可选模型：
  - `deepseek-v4-flash`
  - `deepseek-v4-pro`
- API Key：`DEEPSEEK_API_KEY`

## DeepSeek API 调用示例

```ts
import OpenAI from "openai";

const deepseek = new OpenAI({
  baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
  apiKey: process.env.DEEPSEEK_API_KEY,
});

const response = await deepseek.chat.completions.create({
  model: selectedModel || process.env.DEEPSEEK_DEFAULT_MODEL || "deepseek-v4-flash",
  messages: [
    {
      role: "system",
      content: "You are an expert audio script editor and TTS prompt engineer."
    },
    {
      role: "user",
      content: userPrompt
    }
  ],
  response_format: { type: "json_object" },
  stream: false
});
```

# DeepSeek AI 优化能力

必须实现“可选 AI 优化”。所有入口都要支持：

1. 不优化：原文直接送 Fish TTS
2. 轻度优化：修正标点、断句、停顿、数字读法
3. 表达优化：加入情绪、语气、停顿标签
4. 旁白优化：整理成专业旁白稿
5. 多角色优化：自动识别旁白和角色对话
6. 自定义 Prompt：用户写自己的优化要求

## AI 优化输出必须是 JSON

后端必须要求 DeepSeek 输出结构化 JSON，不允许直接依赖自然语言。

```ts
export type AiOptimizedProject = {
  title: string;
  language: string;
  summary: string;
  mode: "single_voice" | "multi_role" | "narration" | "dialogue" | "mixed";
  segments: AiSegment[];
  roles: AiRole[];
  warnings?: string[];
};

export type AiRole = {
  role_id: string;
  role_name: string;
  role_type: "narrator" | "character" | "aside" | "system" | "unknown";
  description?: string;
  suggested_voice_style?: string;
  suggested_emotion_range?: string[];
  default_fish_params?: Partial<FishTTSRequest>;
  voice_binding?: VoiceBinding | null;
};

export type AiSegment = {
  segment_id: string;
  order: number;
  role_id: string;
  role_name: string;
  segment_type: "narration" | "dialogue" | "aside" | "sound_effect" | "pause";
  original_text: string;
  optimized_text: string;
  tts_text: string;
  emotion_tags: string[];
  stage_direction?: string;
  pronunciation_notes?: string[];
  pause_after_ms?: number;
  fish_params: Partial<FishTTSRequest>;
};
```

## AI 优化系统 Prompt

必须在后端实现下面这个系统 Prompt，可配置但默认使用它：

```txt
You are an expert audio drama editor, audiobook narrator, localization editor, and TTS prompt engineer.

Your job is to transform user text into production-ready TTS segments for Fish Audio S2.1 Pro.

Rules:
1. Output valid JSON only.
2. Do not use Markdown.
3. Keep the user's meaning unchanged.
4. Split long text into natural audio segments.
5. Detect narrator, characters, dialogue, inner monologue, aside, and sound-effect style text.
6. For Fish S2 models, use square bracket cues such as [happy], [sad], [excited], [soft tone], [whispering], [laughing], [sigh], [pause], [long pause].
7. Do not use S1-style parenthesis emotion syntax such as (happy).
8. Each segment must include original_text, optimized_text, and tts_text.
9. tts_text must be directly sendable to Fish Audio TTS.
10. For multi-role text, assign stable role_id values such as narrator, role_hero, role_villain, role_child.
11. Add reasonable pause_after_ms between segments.
12. Provide suggested voice style for each role.
13. Keep each tts_text segment reasonably short for stable TTS.
14. Do not invent plot facts, names, or content not implied by the original text.
15. If text contains explicit speaker names, preserve them as role names.
16. If the user asks for narration, optimize as professional narration.
17. If the user asks for dialogue, optimize as audio drama.
18. If the user asks for short-form video, optimize pacing, emotion, and hooks.
19. Return JSON matching this schema:
{
  "title": "string",
  "language": "string",
  "summary": "string",
  "mode": "single_voice | multi_role | narration | dialogue | mixed",
  "roles": [
    {
      "role_id": "string",
      "role_name": "string",
      "role_type": "narrator | character | aside | system | unknown",
      "description": "string",
      "suggested_voice_style": "string",
      "suggested_emotion_range": ["string"],
      "default_fish_params": {}
    }
  ],
  "segments": [
    {
      "segment_id": "string",
      "order": 1,
      "role_id": "string",
      "role_name": "string",
      "segment_type": "narration | dialogue | aside | sound_effect | pause",
      "original_text": "string",
      "optimized_text": "string",
      "tts_text": "string",
      "emotion_tags": ["string"],
      "stage_direction": "string",
      "pronunciation_notes": ["string"],
      "pause_after_ms": 300,
      "fish_params": {}
    }
  ],
  "warnings": ["string"]
}
```

# 主功能模块

## 1. 单文本快速生成

首页 `/` 必须支持：

- 直接输入文本
- 上传单个 `.txt`
- 选择是否 AI 优化
- 选择 AI 模型，默认 `deepseek-v4-flash`
- 选择 AI 优化模式：
  - 不优化
  - 轻度优化
  - 表达优化
  - 旁白优化
  - 多角色拆分
  - 自定义 Prompt
- 展示 AI 优化后的语音文本
- 用户可编辑优化后的文本
- 可选择默认音色 / reference_id / 临时参考音频克隆 / 持久化克隆音色
- 调 Fish `s2.1-pro-free` 生成音频
- 显示播放器
- 下载音频
- 下载优化文本

流程：

```txt
文本输入
→ 可选 AI 优化
→ 输出 optimized_text / tts_text
→ 选择音色或克隆
→ Fish TTS 生成
→ 播放 / 下载
```

## 2. 多 TXT 批量生成

`/batch` 页面必须支持：

- 一次上传多个 `.txt`
- 每个文件单独读取
- 每个文件单独 AI 优化
- 每个文件显示优化后的语音文本
- 用户可逐个编辑
- 每个文件可选择：
  - 使用全局音色
  - 单独设置 reference_id
  - 单独上传参考音频进行临时克隆
  - 单独创建持久化克隆音色
- 每个文件生成独立音频
- 每个文件可下载：
  - 原始文本
  - AI 优化文本
  - 生成音频
- 全部完成后可批量下载 ZIP

批量 ZIP 结构：

```txt
batch-output.zip
  manifest.json
  file-001/
    original.txt
    optimized.json
    optimized.txt
    audio.mp3
  file-002/
    original.txt
    optimized.json
    optimized.txt
    audio.mp3
```

## 3. 多角色音频剧 / 旁白生成

必须支持一段文本 AI 优化为多角色项目。

页面 `/studio` 或主页面的高级模式支持：

- 输入长文本
- 选择“多角色拆分”
- DeepSeek 输出：
  - roles
  - segments
- UI 展示角色表：
  - 角色名
  - 角色类型
  - 描述
  - 推荐音色风格
  - 绑定音色
- UI 展示分段表：
  - 序号
  - 角色
  - 原文
  - 优化文本
  - TTS 文本
  - 情绪标签
  - Fish 参数
  - 单段试听按钮
  - 重生成按钮

角色音色绑定方式：

1. 默认音色
2. 输入已有 `reference_id`
3. 从声音库选择
4. 上传参考音频临时克隆
5. 创建持久化克隆声音模型

生成流程：

```txt
DeepSeek 多角色拆分
→ 每个角色绑定音色
→ 每个 segment 使用对应角色音色生成
→ 按 order 排序
→ 插入 pause_after_ms 静音
→ ffmpeg 合并
→ 输出完整音频
```

## 4. 先试听，再批量克隆生成

每个角色或每个音色都必须支持：

- 单段试听
- 试听满意后锁定该音色配置
- 批量生成全部使用该配置
- 如果不满意：
  - 调整 `temperature`
  - 调整 `top_p`
  - 调整 `speed`
  - 调整 `volume`
  - 调整 `latency`
  - 更换 `reference_id`
  - 更换参考音频
  - 重新克隆

实现“试听队列”和“正式生成队列”分离：

```ts
type GenerationMode = "preview" | "final";

type SegmentGenerationTask = {
  task_id: string;
  mode: GenerationMode;
  segment_id: string;
  role_id: string;
  tts_text: string;
  voice_binding: VoiceBinding;
  fish_params: FishTTSRequest;
  status: "pending" | "running" | "success" | "failed" | "skipped";
  audio_path?: string;
  error?: string;
};
```

# 克隆功能要求

所有生成入口都必须支持克隆，包括：

- 单文本生成
- 单 txt 生成
- 多 txt 批量生成
- 多角色分段生成
- 单段试听
- 批量正式生成

## VoiceBinding 类型

```ts
export type VoiceBinding =
  | {
      type: "default";
      label: "Default Fish Voice";
    }
  | {
      type: "reference_id";
      reference_id: string;
      label?: string;
    }
  | {
      type: "instant_clone";
      references: {
        file_id: string;
        filename: string;
        transcript: string;
      }[];
      label?: string;
    }
  | {
      type: "persistent_clone";
      model_id: string;
      title: string;
      state: "created" | "training" | "trained" | "failed";
      label?: string;
    };
```

## 临时克隆

临时克隆使用 Fish TTS 的 `references` 参数。

要求：

- 上传 WAV / MP3 / M4A / OPUS
- 每条参考音频必须允许填写 transcript
- transcript 应尽量准确
- 请求 Fish TTS 时使用 `application/msgpack`
- 后端使用 MessagePack 序列化，不要把音频 base64 塞进 JSON
- 支持多个参考音频
- 多角色场景支持二维 `references`

## 持久化克隆

使用 Fish `POST /model` 创建 voice model。

表单字段：

- `type`: `"tts"`
- `title`
- `train_mode`: `"fast"`
- `voices`: file[]
- `visibility`: `"private" | "unlist" | "public"`
- `description`
- `cover_image`
- `texts`: string[]
- `tags`: string[]
- `enhance_audio_quality`: boolean
- `generate_sample`: boolean

要求：

- 使用 `multipart/form-data`
- 不要手动写死 multipart boundary
- 创建完成后保存 `_id` 作为 `reference_id`
- 轮询或重新获取 model 状态
- 只有 `state === "trained"` 才允许正式批量使用
- 支持声音库列表、搜索、更新、删除

# 页面设计

## `/` 主工作台

功能：

- 文本输入
- 单 `.txt` 上传
- AI 优化开关
- DeepSeek 模型选择，默认 `deepseek-v4-flash`
- AI 优化模式选择
- 自定义 AI Prompt
- 优化结果编辑器
- 音色选择 / 克隆配置
- Fish 参数面板
- 生成按钮
- 播放器
- 下载按钮
- 请求 JSON 预览
- curl 复制

## `/batch` 批量页面

功能：

- 多 `.txt` 上传
- 文件队列
- 每个文件独立状态
- 每个文件独立 AI 优化
- 每个文件独立音色配置
- 批量生成
- 并发控制
- 失败重试
- 批量下载 ZIP

状态：

```ts
type BatchFileJob = {
  file_id: string;
  filename: string;
  original_text: string;
  optimized_project?: AiOptimizedProject;
  voice_binding: VoiceBinding;
  fish_params: FishTTSRequest;
  ai_status: "pending" | "running" | "success" | "failed" | "skipped";
  tts_status: "pending" | "running" | "success" | "failed" | "skipped";
  audio_path?: string;
  optimized_text_path?: string;
  error?: string;
};
```

## `/studio` 多角色工作台

功能：

- 输入长文本
- DeepSeek 多角色拆分
- 角色列表
- 分段列表
- 每个角色绑定音色
- 每段独立编辑 TTS 文本
- 每段试听
- 批量生成所有段
- 插入静音停顿
- 合并完整音频
- 导出：
  - project.json
  - optimized-script.txt
  - segments.csv
  - merged.mp3
  - all-segments.zip

## `/voices` 声音库和克隆管理

功能：

- 列出 Fish voices
- 搜索 public voices
- 只看我的 voices
- 获取 reference_id
- 新建持久化克隆
- 上传多个样本
- 样本文本 transcript
- 设置 title / tags / visibility
- 更新 voice metadata
- 删除 voice
- 复制 reference_id
- 试听该 voice

## `/history`

保存历史：

```ts
type HistoryItem = {
  id: string;
  created_at: string;
  mode: "single" | "batch" | "studio";
  title: string;
  original_text?: string;
  optimized_project?: AiOptimizedProject;
  fish_params: FishTTSRequest;
  deepseek_model?: string;
  ai_mode?: string;
  voice_bindings: Record<string, VoiceBinding>;
  outputs: {
    audio_files: string[];
    merged_audio?: string;
    zip_file?: string;
    optimized_text?: string;
  };
};
```

功能：

- 查看历史
- 重新加载项目
- 重新生成
- 删除记录
- 清理输出文件

## `/settings`

功能：

- Fish API 健康检查
- DeepSeek API 健康检查
- 默认 DeepSeek 模型
- 默认 Fish 参数
- 默认输出格式
- 默认并发数
- 默认音色
- 默认 AI 优化模式
- 是否保存音频历史
- 输出目录清理

# Fish 参数 UI

参数必须完整、可控、可重置、可保存为预设。

## 基础参数

- `format`
  - mp3 / wav / pcm / opus
  - 默认 mp3
- `sample_rate`
  - null / 8000 / 16000 / 24000 / 32000 / 44100 / 48000
  - 根据 format 动态提示可用值
- `mp3_bitrate`
  - 64 / 128 / 192
  - 默认 128
  - 仅 mp3 显示
- `opus_bitrate`
  - -1000 / 24000 / 32000 / 48000 / 64000
  - 默认 -1000
  - 仅 opus 显示
- `latency`
  - normal / balanced / low
  - 默认 normal
- `normalize`
  - boolean
  - 默认 true

## 采样参数

- `temperature`
  - slider + number input
  - 范围 0 到 1
  - 默认 0.7
- `top_p`
  - slider + number input
  - 范围 0 到 1
  - 默认 0.7

## Prosody 参数

- `prosody.speed`
  - 建议 UI 范围 0.5 到 2.0
  - 默认 1.0
- `prosody.volume`
  - 建议 UI 范围 -20 到 20
  - 默认 0
- `prosody.normalize_loudness`
  - boolean
  - 默认 true

## 分块和稳定性参数

- `chunk_length`
  - 范围 100 到 300
  - 默认 300
- `min_chunk_length`
  - 范围 0 到 100
  - 默认 50
- `condition_on_previous_chunks`
  - boolean
  - 默认 true
- `max_new_tokens`
  - integer
  - 默认 1024
- `repetition_penalty`
  - number
  - 默认 1.2
- `early_stop_threshold`
  - 范围 0 到 1
  - 默认 1

# 情绪和风格标签工具栏

Fish S2 系列应使用方括号 cue。

UI 提供一键插入：

## 情绪

- `[happy]`
- `[sad]`
- `[angry]`
- `[excited]`
- `[calm]`
- `[nervous]`
- `[confident]`
- `[surprised]`
- `[empathetic]`
- `[sarcastic]`
- `[serious]`
- `[curious]`

## 语气

- `[soft tone]`
- `[whispering]`
- `[shouting]`
- `[in a hurry tone]`
- `[warm tone]`
- `[cold tone]`
- `[dramatic tone]`

## 声音动作

- `[laughing]`
- `[chuckling]`
- `[sigh]`
- `[gasp]`
- `[inhale]`
- `[exhale]`
- `[pause]`
- `[long pause]`
- `[audience laughing]`
- `[background laughter]`

## 自定义标签

允许用户输入任意 bracket cue，例如：

- `[whispers sweetly]`
- `[laughing nervously]`
- `[speaks like a documentary narrator]`
- `[tired but gentle]`

# 后端 API 设计

## `POST /api/ai/optimize`

用途：单文本 AI 优化。

入参：

```ts
{
  text: string;
  mode: "none" | "light" | "expressive" | "narration" | "multi_role" | "custom";
  custom_prompt?: string;
  model?: "deepseek-v4-flash" | "deepseek-v4-pro" | string;
  output_language?: string;
}
```

出参：

```ts
{
  project: AiOptimizedProject;
}
```

如果 `mode = none`，后端不调用 DeepSeek，直接构造单段 project。

## `POST /api/ai/optimize-files`

用途：多个 txt 分别 AI 优化。

入参：multipart/form-data

- `files`: txt[]
- `mode`
- `custom_prompt`
- `model`
- `output_language`

出参：

```ts
{
  jobs: BatchFileJob[];
}
```

要求：

- 每个文件单独调用 DeepSeek
- 支持并发限制
- 失败不影响其他文件
- 每个文件输出 optimized.json 和 optimized.txt

## `POST /api/tts`

用途：普通 JSON TTS。

入参：

```ts
{
  text: string;
  voice_binding: VoiceBinding;
  fish_params: FishTTSRequest;
}
```

逻辑：

- 如果 `voice_binding.type = default`，不传 `reference_id`
- 如果 `voice_binding.type = reference_id`，传 `reference_id`
- 如果 `voice_binding.type = persistent_clone`，传 `model_id` 作为 `reference_id`
- 如果 `voice_binding.type = instant_clone`，转到 `/api/tts-msgpack` 逻辑
- Header 必须包含 `model: s2.1-pro-free`
- 返回音频二进制或保存后的 URL

## `POST /api/tts-msgpack`

用途：临时参考音频克隆 TTS。

入参：multipart/form-data

- `text`
- `fish_params`: JSON
- `reference_files[]`
- `reference_transcripts[]`

逻辑：

- 读取上传音频 Buffer
- 组装 `references`
- 使用 MessagePack 序列化
- 调用 Fish `POST /v1/tts`
- Header：
  - `Authorization: Bearer <FISH_API_KEY>`
  - `Content-Type: application/msgpack`
  - `model: s2.1-pro-free`

## `POST /api/segments/generate`

用途：多角色分段生成。

入参：

```ts
{
  project: AiOptimizedProject;
  role_voice_bindings: Record<string, VoiceBinding>;
  default_fish_params: FishTTSRequest;
  mode: "preview" | "final";
  segment_ids?: string[];
}
```

逻辑：

- 按 order 排序 segments
- 每段取对应 role 的 voice binding
- 合并全局 Fish 参数、角色默认参数、segment 参数
- 逐段调用 TTS
- 每段生成后保存音频路径
- 插入 pause_after_ms 对应静音片段
- 如果 mode=final，生成全部后合并完整音频

## `POST /api/audio/merge`

用途：合并音频。

入参：

```ts
{
  audio_paths: string[];
  pauses?: {
    after_audio_path: string;
    pause_ms: number;
  }[];
  output_format: "mp3" | "wav" | "opus";
}
```

逻辑：

- 使用 ffmpeg
- 统一 sample rate / channel / format
- 插入静音
- concat 合并
- 输出 merged 文件

## `POST /api/batch/generate`

用途：批量文件生成。

入参：

```ts
{
  jobs: BatchFileJob[];
  global_voice_binding?: VoiceBinding;
  per_file_voice_bindings?: Record<string, VoiceBinding>;
  fish_params: FishTTSRequest;
  generate_mode: "single_voice_per_file" | "multi_role_per_file";
  output_format: "mp3" | "wav" | "opus";
}
```

逻辑：

- 对每个 job：
  - 使用已有 optimized_project
  - 如果没有，则先 AI optimize
  - 根据项目类型生成音频
  - 保存结果
- 所有 job 完成后生成 ZIP
- 返回 manifest 和下载链接

## `POST /api/voices/create`

用途：创建持久化克隆 voice。

入参：multipart/form-data

- `title`
- `description`
- `visibility`
- `voices[]`
- `texts[]`
- `tags[]`
- `enhance_audio_quality`
- `generate_sample`

逻辑：

- 调 Fish `POST /model`
- `type = "tts"`
- `train_mode = "fast"`
- 保存返回 `_id`
- 返回 voice model 信息

## `GET /api/voices`

用途：列出 Fish voices。

支持 query：

- `self_only`
- `title`
- `tags`
- `language`
- `page_size`
- `page_number`

## `GET /api/voices/:id`

获取单个 voice model。

## `PATCH /api/voices/:id`

更新 title、description、tags、visibility。

## `DELETE /api/voices/:id`

删除 voice model。

## `GET /api/download/:id`

下载单个文件。

## `GET /api/projects/:id/zip`

下载项目 ZIP。

# 音频合并要求

使用 ffmpeg 实现：

1. 所有片段转为统一格式
2. 支持插入静音
3. 支持按顺序合并
4. 支持输出 mp3 / wav / opus
5. 合并失败时返回明确错误
6. 保留每个片段原始音频，便于单段重生成
7. 生成 `manifest.json`

manifest 示例：

```json
{
  "project_id": "project_xxx",
  "title": "My Audio Project",
  "created_at": "2026-07-02T00:00:00.000Z",
  "fish_model": "s2.1-pro-free",
  "deepseek_model": "deepseek-v4-flash",
  "segments": [
    {
      "order": 1,
      "role_id": "narrator",
      "role_name": "Narrator",
      "text": "[soft tone] Once upon a time...",
      "audio_file": "segments/001-narrator.mp3",
      "pause_after_ms": 300
    }
  ],
  "merged_audio": "merged.mp3"
}
```

# 前端交互细节

## 单文本生成

按钮流程：

1. “AI 优化”
2. “试听当前文本”
3. “生成音频”
4. “下载音频”
5. “下载优化文本”

如果关闭 AI 优化：

- 直接将原始文本作为 `tts_text`
- 仍可插入情绪标签
- 仍支持音色克隆
- 仍支持完整 Fish 参数

## 批量生成

按钮流程：

1. “上传 TXT”
2. “批量 AI 优化”
3. “编辑优化结果”
4. “批量试听”
5. “正式批量生成”
6. “下载 ZIP”

每个文件卡片显示：

- 文件名
- 原文字数
- AI 状态
- TTS 状态
- 音色绑定
- 生成耗时
- 下载优化文本
- 下载音频
- 错误信息
- 重试按钮

## 多角色 Studio

按钮流程：

1. “AI 分角色”
2. “绑定角色音色”
3. “逐段试听”
4. “批量生成全部片段”
5. “合并完整音频”
6. “下载完整项目 ZIP”

每个角色卡片显示：

- 角色名
- 类型
- 描述
- 推荐音色
- 当前音色绑定
- 上传参考音频
- 创建克隆按钮
- 试听按钮
- 锁定音色按钮

# 错误处理

必须处理：

## Fish 错误

- 400：参数错误
- 401：Fish API Key 无效或缺失
- 402：余额、计费或额度相关问题
- 422：请求校验错误
- 429：限流
- 5xx：Fish 服务端错误

## DeepSeek 错误

- API Key 缺失
- 模型不存在
- JSON 输出解析失败
- 输出 schema 不匹配
- 上下文过长
- 限流
- 服务端错误

## 文件错误

- 非 txt 文件
- 文本为空
- 文件太大
- 音频格式不支持
- ffmpeg 未安装
- 合并失败
- ZIP 生成失败

UI 要求：

- 所有错误显示人类可读信息
- 提供“复制错误详情”
- 批量任务中单个失败不能中断全部
- 支持失败重试
- 对 429 做指数退避，不要无限重试

# 安全要求

- API Key 只能在服务端
- `.env` 必须加入 `.gitignore`
- 前端不能出现任何 Key
- 所有 Fish / DeepSeek 调用都走 Express 后端
- 上传文件限制大小
- 上传音频只在任务目录使用
- 不默认公开任何克隆声音
- 持久化克隆默认 `visibility = private`
- 删除项目时清理临时文件
- 不向 Fish 和 DeepSeek 以外的第三方发送用户文本或音频
- README 中提醒用户：只能克隆自己拥有权利或获得授权的声音

# 数据模型

## Project

```ts
type Project = {
  project_id: string;
  title: string;
  mode: "single" | "batch" | "studio";
  created_at: string;
  updated_at: string;
  deepseek_model: string;
  fish_model: "s2.1-pro-free";
  ai_mode: string;
  original_text?: string;
  optimized_project?: AiOptimizedProject;
  fish_params: FishTTSRequest;
  voice_bindings: Record<string, VoiceBinding>;
  outputs: ProjectOutputs;
};
```

## ProjectOutputs

```ts
type ProjectOutputs = {
  optimized_json?: string;
  optimized_txt?: string;
  segment_audio_files?: string[];
  merged_audio?: string;
  zip_file?: string;
  manifest?: string;
};
```

# 预设

## Fish 参数预设

1. 高质量旁白

```json
{
  "format": "mp3",
  "sample_rate": 44100,
  "mp3_bitrate": 192,
  "latency": "normal",
  "temperature": 0.7,
  "top_p": 0.7,
  "chunk_length": 300,
  "normalize": true,
  "prosody": {
    "speed": 1,
    "volume": 0,
    "normalize_loudness": true
  },
  "condition_on_previous_chunks": true,
  "repetition_penalty": 1.2
}
```

1. 快速预览

```json
{
  "format": "mp3",
  "sample_rate": 44100,
  "mp3_bitrate": 128,
  "latency": "balanced",
  "temperature": 0.7,
  "top_p": 0.7,
  "chunk_length": 150,
  "min_chunk_length": 50
}
```

1. 实时交互

```json
{
  "format": "opus",
  "sample_rate": 48000,
  "opus_bitrate": -1000,
  "latency": "low",
  "chunk_length": 100,
  "min_chunk_length": 30
}
```

1. 长文本稳定

```json
{
  "format": "mp3",
  "sample_rate": 44100,
  "mp3_bitrate": 128,
  "latency": "normal",
  "temperature": 0.6,
  "top_p": 0.7,
  "chunk_length": 300,
  "condition_on_previous_chunks": true,
  "repetition_penalty": 1.2,
  "early_stop_threshold": 1
}
```

## AI 优化预设

1. 轻度断句
2. 专业旁白
3. 短视频口播
4. 有声书
5. 多角色广播剧
6. 儿童故事
7. 纪录片旁白
8. 情绪丰富对话

# Timestamp Streaming 预留功能

实现或预留 `/timestamp` 页面：

- 调 Fish `POST /v1/tts/stream/with-timestamp`
- 解析 SSE
- 每个事件包含：
  - `audio_base64`
  - `content`
  - `chunk_seq`
  - `chunk_audio_offset_sec`
  - `alignment`
- 前端按顺序拼接 `audio_base64`
- 对相同 `chunk_seq` 的 alignment 使用最新快照覆盖旧快照
- 用 `alignment.segments + chunk_audio_offset_sec` 生成全局时间线
- 导出：
  - timeline.json
  - SRT
  - VTT

# WebSocket Live 预留功能

实现或预留 `/live` 页面：

- 后端做 WebSocket proxy，禁止前端直连 Fish 并携带 API Key
- Fish endpoint：`wss://api.fish.audio/v1/tts/live`
- start event：

```json
{
  "event": "start",
  "request": {
    "text": "",
    "format": "mp3",
    "chunk_length": 300,
    "reference_id": "optional-reference-id",
    "latency": "normal"
  }
}
```

- text event：

```json
{
  "event": "text",
  "text": "Hello, this is streaming text. "
}
```

- flush event：

```json
{
  "event": "flush"
}
```

- stop event：

```json
{
  "event": "stop"
}
```

# README 要求

README 必须包含：

1. 项目介绍：VoxWeaver Studio
2. 功能列表
3. Fish Audio API Key 获取方式
4. DeepSeek API Key 获取方式
5. `.env` 配置
6. 安装依赖
7. ffmpeg 安装说明
8. 启动前端和后端
9. 单文本生成教程
10. 多 txt 批量生成教程
11. 多角色 Studio 教程
12. reference_id 使用教程
13. 临时克隆教程
14. 持久化克隆教程
15. Fish `s2.1-pro-free` 参数说明
16. DeepSeek `deepseek-v4-flash` 说明
17. 常见错误排查
18. 安全和授权提醒

# 最低可验收标准

第一阶段 MVP 必须真实可用：

1. 本地启动前端和后端
2. 输入文本
3. 可选择是否 AI 优化
4. 默认 DeepSeek 模型为 `deepseek-v4-flash`
5. 默认 Fish 模型为 `s2.1-pro-free`
6. 调用 Fish 生成 mp3
7. 播放和下载音频
8. 上传单个 txt 并生成音频
9. 支持 reference_id 音色
10. 支持基础 Fish 参数调整

第二阶段必须完成：

1. 多 txt 上传
2. 每个 txt 单独 AI 优化
3. 输出每个 txt 的优化文本
4. 批量生成音频
5. 批量下载 ZIP
6. 支持每个文件绑定不同音色或克隆音色

第三阶段必须完成：

1. 多角色 AI 拆分
2. 角色音色绑定
3. 每段试听
4. 全部片段批量生成
5. 插入停顿
6. 合并完整音频

第四阶段必须完成：

1. 临时参考音频克隆
2. 持久化克隆
3. voices 列表
4. voice 状态检查
5. voice 更新和删除

请先实现 MVP，再逐步补全高级功能。核心 TTS、DeepSeek 优化、txt 上传、音频生成、音频下载必须是真实可用代码，不要只写伪代码。