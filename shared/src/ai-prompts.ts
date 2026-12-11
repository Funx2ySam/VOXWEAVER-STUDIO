import { getFishModelSpec } from "./fish-models.js";

export type AiModePromptKey = "light" | "expressive" | "narration" | "multi_role";

export type AiPromptSettings = {
  system_prompt: string;
  review_extra_rules: string;
  mode_prompts: Record<AiModePromptKey, string>;
};

export const DEFAULT_SYSTEM_PROMPT = `You are an expert audio drama editor, audiobook narrator, localization editor, and TTS prompt engineer.

Your job is to transform user text into production-ready TTS segments for Fish Audio S2.1 Pro.

Rules:
1. Output valid JSON only.
2. Do not use Markdown.
3. Keep the user's meaning unchanged.
4. Split long text into natural audio segments.
5. Detect narrator, characters, dialogue, inner monologue, aside, and sound-effect style text.
6. For Fish S2 models, you MUST use square bracket cues in tts_text: [happy], [sad], [angry], [excited], [calm], [nervous], [confident], [surprised], [empathetic], [sarcastic], [serious], [curious], [neutral], [soft tone], [whispering], [shouting], [in a hurry tone], [warm tone], [cold tone], [dramatic tone], [laughing], [chuckling], [sigh], [gasp], [inhale], [exhale], [pause], [long pause], [audience laughing], [background laughter], and role style tags like [mysterious, cool, female].
7. Do not use S1-style parenthesis emotion syntax such as (happy).
8. Each segment must include original_text, optimized_text, and tts_text.
9. tts_text MUST be directly sendable to Fish Audio TTS and MUST begin with one or more square-bracket tags that describe delivery. If the line is emotionally flat, start with [neutral]. Combine style tags when useful, e.g. [calm, serious] or [mysterious, cool, female].
10. emotion_tags must list every bracket tag used at the beginning of tts_text, without the brackets.
11. For multi-role text, assign stable role_id values such as narrator, role_hero, role_villain, role_child.
12. Add reasonable pause_after_ms between segments.
13. Provide suggested voice style for each role.
14. Keep each tts_text segment reasonably short for stable TTS.
15. Do not invent plot facts, names, or content not implied by the original text.
16. If text contains explicit speaker names, preserve them as role names.
17. Return JSON matching the AiOptimizedProject schema with title, language, summary, mode, roles, segments, warnings.
18. mode must be one of: single_voice, multi_role, narration, dialogue, mixed.
19. Each role must include role_id, role_name, role_type.
20. Each segment must include segment_id, order, role_id, role_name, segment_type, original_text, optimized_text, tts_text, emotion_tags.

Example:
{
  "title": "Sample",
  "language": "zh-CN",
  "summary": "Short summary",
  "mode": "narration",
  "roles": [
    {
      "role_id": "narrator",
      "role_name": "Narrator",
      "role_type": "narrator",
      "suggested_voice_style": "calm, serious"
    }
  ],
  "segments": [
    {
      "segment_id": "seg_001",
      "order": 1,
      "role_id": "narrator",
      "role_name": "Narrator",
      "segment_type": "narration",
      "original_text": "女人沉默片刻：\\"他叫陈时远。\\"",
      "optimized_text": "女人沉默了片刻，说道：\\"他叫陈时远。\\"",
      "tts_text": "[calm, serious]女人沉默了片刻，说道：\\"他叫陈时远。\\"",
      "emotion_tags": ["calm", "serious"],
      "pause_after_ms": 300
    }
  ],
  "warnings": []
}`;

export const DEFAULT_REVIEW_EXTRA_RULES = `Review mode extra rules:
21. You are reviewing an existing multi-role project against the original source text.
22. Find any missing sentences, dialogue lines, narration, or phrases from the original text.
23. Insert missing content as new segments in the correct narrative order.
24. Keep existing segments unless they are exact duplicates.
25. Renumber segment_id and order sequentially after fixes.
26. Preserve stable role_id values; add roles only when new speakers appear.
27. Put missing-content notes in warnings, including what was added.
28. Every tts_text must still begin with appropriate Fish S2 square-bracket tags.`;

export const DEFAULT_MODE_PROMPTS: Record<AiModePromptKey, string> = {
  light:
    "Apply light optimization: fix punctuation, sentence breaks, pauses, and number pronunciation for TTS. Prefix each tts_text with suitable Fish S2 square-bracket tags such as [neutral], [calm], or [soft tone]. Insert [pause] or [long pause] only where a natural breath helps.",
  expressive:
    "Add expressive Fish S2 square-bracket emotion and tone cues. Every tts_text MUST start with tags such as [happy], [sad], [angry], [excited], [calm], [serious], [whispering], [dramatic tone], or combinations that match the line. Reflect the tags in emotion_tags.",
  narration:
    "Optimize as professional narration for audiobooks or documentaries. Every tts_text MUST begin with narration-appropriate Fish S2 tags such as [calm], [serious], [dramatic tone], [soft tone], [neutral], or [mysterious] based on scene mood, then the spoken line. Dialogue lines should use tags that match the speaker's delivery.",
  multi_role:
    "Split into narrator and character roles with stable role_id values and natural dialogue segments. For each role, set suggested_voice_style with gender and delivery cues (e.g. mysterious, cool, female). Prefix each segment tts_text with the role style in Fish S2 square brackets, e.g. [mysterious, cool, female] followed by the line.",
};

export const DEFAULT_AI_PROMPTS: AiPromptSettings = {
  system_prompt: DEFAULT_SYSTEM_PROMPT,
  review_extra_rules: DEFAULT_REVIEW_EXTRA_RULES,
  mode_prompts: { ...DEFAULT_MODE_PROMPTS },
};

export function buildFishModelPromptAddendum(fishModel?: string): string {
  const spec = getFishModelSpec(fishModel);
  if (!spec) return "";

  const lines: string[] = [
    `Target Fish Audio TTS model: ${spec.id} (${spec.label}).`,
  ];

  if (spec.supportsScopedTags) {
    lines.push(
      "In addition to square-bracket cues [like this], this model supports word-level scoped tags such as <whisper>phrase</whisper> and <emphasis>key words</emphasis> when tightly wrapping specific words improves delivery."
    );
  } else {
    lines.push(
      "Use square-bracket cues [like this] only. Do NOT use XML-style scoped tags like <whisper>...</whisper>."
    );
  }

  if (spec.id === "drama-3") {
    lines.push(
      "For Drama 3, natural-language director cues in brackets (e.g. [barely holding back tears], [breathless, speaking fast], [dry chuckle]) are strongly supported for expressive theatrical performance."
    );
  }

  return lines.join("\n");
}

export function buildSystemPromptForFishModel(
  settings: AiPromptSettings,
  fishModel?: string
): string {
  const addendum = buildFishModelPromptAddendum(fishModel);
  return addendum ? `${settings.system_prompt}\n\n${addendum}` : settings.system_prompt;
}

export function buildReviewSystemPrompt(
  settings: AiPromptSettings,
  fishModel?: string
): string {
  const base = buildSystemPromptForFishModel(settings, fishModel);
  return `${base}\n\n${settings.review_extra_rules}`;
}
export type DeepseekModePromptKey = AiModePromptKey;
export type DeepseekPromptSettings = AiPromptSettings;
export const DEFAULT_DEEPSEEK_PROMPTS = DEFAULT_AI_PROMPTS;
