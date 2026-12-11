import { useState } from "react";
import { Pencil, List } from "lucide-react";
import { useSettingsStore } from "../stores/settings";

type Props = {
  value: string;
  onChange: (model: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
};

export function AiModelSelect({ value, onChange, label, disabled, className }: Props) {
  const aiModels = useSettingsStore((s) => s.aiModels);
  const options = Array.from(new Set([value, ...aiModels].filter(Boolean)));
  const [customInput, setCustomInput] = useState(false);

  return (
    <div className={className ?? "space-y-1.5"}>
      <div className="flex items-center justify-between gap-2">
        {label && (
          <label className="text-xs font-medium text-[var(--muted-foreground)]">{label}</label>
        )}
        <button
          type="button"
          onClick={() => setCustomInput((prev) => !prev)}
          disabled={disabled}
          className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-50"
          title={customInput ? "Select from configured list" : "Enter custom model ID"}
        >
          {customInput ? <List className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
          {customInput ? "List" : "Custom"}
        </button>
      </div>
      {customInput ? (
        <input
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. gpt-4o-mini / deepseek-chat / llama3.3"
          className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-50"
        />
      ) : (
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-50"
        >
          {options.map((modelId) => (
            <option key={modelId} value={modelId}>
              {modelId}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
