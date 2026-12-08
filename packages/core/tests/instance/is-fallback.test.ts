/**
 * The seam behind every binding's `isFallback` (2026-12-08): `Core.r(state, ns) > 1` when a
 * catalog of the chain is in but none of the locale's own chain (the locale and its parents).
 * One row per chain shape; `ready` is `!!Core.r`, the binding's `isReady`.
 */
import { describe, expect, it } from "vitest";
import { createI18n, type I18nOptions } from "../../src/instance";
import { core, state, view } from "../../src/internal";

const read = (o: I18nOptions, locale?: string) => {
  const i18n = createI18n({ onError: () => {}, ...o });
  const s = locale ? view(i18n, state(i18n), {}, locale) : state(i18n);
  const r = core(i18n).r(s, "default");
  return { ready: !!r, fallback: r > 1 };
};

describe("Core.r(state, ns) > 1: a fallback locale's catalog alone", () => {
  it.each<[string, I18nOptions, string | undefined, boolean, boolean]>([
    [
      "own catalog in",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { uk: {}, en: {} } } },
      undefined,
      true,
      false,
    ],
    [
      "only the fallback's in",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { en: {} } } },
      undefined,
      true,
      true,
    ],
    [
      "none in",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { de: {} } } },
      undefined,
      false,
      false,
    ],
    [
      "parent in (pt for pt-BR)",
      { locale: "pt-BR", fallbackLocale: "en", catalogs: { default: { pt: {}, en: {} } } },
      undefined,
      true,
      false,
    ],
    [
      "fallback equal to a parent, in",
      { locale: "pt-BR", fallbackLocale: "pt", catalogs: { default: { pt: {} } } },
      undefined,
      true,
      false,
    ],
    [
      "array of fallbacks, the second in",
      { locale: "uk", fallbackLocale: ["de", "en"], catalogs: { default: { en: {} } } },
      undefined,
      true,
      true,
    ],
    [
      "a fallback's parent in (de for de-AT)",
      { locale: "uk", fallbackLocale: ["de-AT", "en"], catalogs: { default: { de: {} } } },
      undefined,
      true,
      true,
    ],
    [
      "per-locale fallback map",
      {
        locale: "uk",
        fallbackLocale: { uk: ["ru"], default: ["en"] },
        catalogs: { default: { ru: {} } },
      },
      undefined,
      true,
      true,
    ],
    [
      "locale equal to the fallback",
      { locale: "en", fallbackLocale: "en", catalogs: { default: { en: {} } } },
      undefined,
      true,
      false,
    ],
    [
      "a null slot for the locale, the fallback's in",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { uk: null, en: {} } } },
      undefined,
      true,
      true,
    ],
    [
      "invalid tag in a view, the fallback's in",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { uk: {}, en: {} } } },
      "not a tag!",
      true,
      true,
    ],
    [
      "invalid tag in a view, no fallback catalog",
      { locale: "uk", fallbackLocale: "en", catalogs: { default: { uk: {} } } },
      "not a tag!",
      false,
      false,
    ],
  ])("%s", (_, o, locale, ready, fallback) => {
    expect(read(o, locale)).toEqual({ ready, fallback });
  });
});
