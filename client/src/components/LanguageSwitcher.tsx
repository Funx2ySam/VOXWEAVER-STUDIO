import { useI18n } from "../i18n";
import { useLocaleStore, type Locale } from "../stores/locale";

export function LanguageSwitcher() {
  const { t, locale } = useI18n();
  const setLocale = useLocaleStore((s) => s.setLocale);

  const options: { value: Locale; label: string }[] = [
    { value: "zh", label: t("lang.zh") },
    { value: "en", label: t("lang.en") },
  ];

  return (
    <div
      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
      role="group"
      aria-label="Language"
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={
            locale === opt.value
              ? "rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white shadow-sm cursor-pointer"
              : "rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          }
          onClick={() => setLocale(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
