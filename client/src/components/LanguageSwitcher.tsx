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
    <div className="lang-switcher" role="group" aria-label="Language">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`lang-switcher-btn${locale === opt.value ? " active" : ""}`}
          onClick={() => setLocale(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}