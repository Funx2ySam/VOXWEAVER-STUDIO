import type { FishModelId } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { useSettingsStore } from "../stores/settings";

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
    <div className={inline ? "field inline-field" : "field"}>
      <label>{label ?? t("fish.modelLabel")}</label>
      <select value={value} onChange={(e) => onChange(e.target.value as FishModelId)}>
        {fishModelSpecs.map((spec) => (
          <option key={spec.id} value={spec.id}>
            {spec.label} ({spec.id}) · {tierLabel(spec.tier)}
          </option>
        ))}
      </select>
      {showHint && activeSpec && (
        <p className="status muted small">
          {locale === "zh" ? activeSpec.description_zh : activeSpec.description_en}
        </p>
      )}
    </div>
  );
}
