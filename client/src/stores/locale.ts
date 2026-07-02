import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Locale = "zh" | "en";

function applyDocumentLang(locale: Locale) {
  document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
}

type LocaleState = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set) => ({
      locale: "zh",
      setLocale: (locale) => {
        applyDocumentLang(locale);
        set({ locale });
      },
    }),
    {
      name: "voxweaver-locale",
      onRehydrateStorage: () => (state) => {
        if (state) applyDocumentLang(state.locale);
      },
    }
  )
);