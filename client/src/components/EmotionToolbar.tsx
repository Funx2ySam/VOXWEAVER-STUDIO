import { useState } from "react";
import { Sparkles } from "lucide-react";
import { getFishModelSpec } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";

const EMOTIONS = [
  "[happy]",
  "[sad]",
  "[angry]",
  "[excited]",
  "[calm]",
  "[nervous]",
  "[confident]",
  "[surprised]",
  "[empathetic]",
  "[sarcastic]",
  "[serious]",
  "[curious]",
];
const TONES = [
  "[soft tone]",
  "[whispering]",
  "[shouting]",
  "[in a hurry tone]",
  "[warm tone]",
  "[cold tone]",
  "[dramatic tone]",
];
const ACTIONS = [
  "[laughing]",
  "[chuckling]",
  "[sigh]",
  "[gasp]",
  "[inhale]",
  "[exhale]",
  "[pause]",
  "[long pause]",
  "[audience laughing]",
  "[background laughter]",
];
const S3_SCOPED_AND_DIRECTOR = [
  "<whisper>...</whisper>",
  "<emphasis>...</emphasis>",
  "[breathless, speaking fast]",
  "[barely holding back tears]",
  "[warm, gentle smile]",
];

type GroupKey = "emotions" | "tones" | "actions" | "director";

type Props = {
  onInsert: (tag: string) => void;
  fishModel?: string;
};

export function EmotionToolbar({ onInsert, fishModel }: Props) {
  const { locale } = useI18n();
  const zh = locale === "zh";
  const supportsScopedTags = getFishModelSpec(fishModel)?.supportsScopedTags ?? false;
  const [group, setGroup] = useState<GroupKey>("emotions");

  const activeGroup = !supportsScopedTags && group === "director" ? "emotions" : group;

  const groups: Array<{ key: GroupKey; label: string; tags: string[] }> = [
    { key: "emotions", label: zh ? "情绪" : "Emotions", tags: EMOTIONS },
    { key: "tones", label: zh ? "语气" : "Tones", tags: TONES },
    { key: "actions", label: zh ? "动作/停顿" : "Actions", tags: ACTIONS },
    ...(supportsScopedTags
      ? [{ key: "director" as const, label: zh ? "S3/Drama 导演词" : "S3 / Director", tags: S3_SCOPED_AND_DIRECTOR }]
      : []),
  ];

  const currentTags = groups.find((g) => g.key === activeGroup)?.tags ?? EMOTIONS;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
      <div className="flex flex-wrap items-center gap-1">
        {groups.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setGroup(item.key)}
            className={cn(
              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer",
              activeGroup === item.key
                ? "bg-[var(--accent)] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            )}
          >
            {item.key === "director" && <Sparkles className="h-3 w-3" />}
            {item.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {currentTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => onInsert(tag)}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}
