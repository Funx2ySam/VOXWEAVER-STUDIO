import { Cpu } from "lucide-react";
import type { FishModelId } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { useSettingsStore } from "../stores/settings";
import { Badge } from "./ui/Badge";

type Props = {
  value: FishModelId;
  onChange: (model: FishModelId) => void;
  label?: string;
  showHint?: boolean;
  inline?: boolean;
};

export function FishModelSelect({
  value,
  onChange,
  label,
  showHint = true,
  inline = false,
}: Props) {
  const { t, locale } = useI18n();
  const fishModelSpecs = useSettingsStore((s) => s.fishModelSpecs);
  const activeSpec = fishModelSpecs.find((m) => m.id === value) ?? fishModelSpecs[0];

  const tierLabel = (tier: "free" | "paid" | "legacy") =>
    tier === "free"
      ? t("fish.tierFree")
      : tier === "paid"
        ? t("fish.tierPaid")
        : t("fish.tierLegacy");

  return (
    <div className={inline ? "field inline-field" : "space-y-2"}>
      <div className="flex items-center justify-between gap-2">
        <label className="m-0 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          <Cpu className="h-3.5 w-3.5 text-[var(--cyan)]" />
          {label ?? t("fish.modelLabel")}
        </label>
        {activeSpec && (
          <div className="flex items-center gap-1">
            <Badge
              variant={
                activeSpec.tier === "free"
                  ? "success"
                  : activeSpec.tier === "paid"
                    ? "accent"
                    : "default"
              }
            >
              {tierLabel(activeSpec.tier)}
            </Badge>
            {activeSpec.supportsScopedTags && <Badge variant="cyan">&lt;tag&gt;</Badge>}
          </div>
        )}
      </div>

      <div className="field mb-0">
        <select value={value} onChange={(e) => onChange(e.target.value as FishModelId)}>
          {fishModelSpecs.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.label} ({spec.id}) · {tierLabel(spec.tier)}
            </option>
          ))}
        </select>
      </div>

      {showHint && activeSpec && (
        <p className="m-0 text-xs leading-relaxed text-[var(--text-muted)]">
          {locale === "zh" ? activeSpec.description_zh : activeSpec.description_en}
        </p>
      )}
    </div>
  );
}
