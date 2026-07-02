import { useMemo } from "react";
import { useLocaleStore } from "../stores/locale";
import { en } from "./en";
import { zh } from "./zh";

function resolve(obj: Record<string, unknown>, path: string): string {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as object)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof cur === "string" ? cur : path;
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? `{${key}}`));
}

function translate(locale: "zh" | "en", key: string, params?: Record<string, string | number>) {
  const messages = locale === "zh" ? zh : en;
  return interpolate(resolve(messages as Record<string, unknown>, key), params);
}

export function getT(key: string, params?: Record<string, string | number>) {
  return translate(useLocaleStore.getState().locale, key, params);
}

export function useI18n() {
  const locale = useLocaleStore((s) => s.locale);

  const t = useMemo(
    () => (key: string, params?: Record<string, string | number>) => translate(locale, key, params),
    [locale]
  );

  return { t, locale };
}