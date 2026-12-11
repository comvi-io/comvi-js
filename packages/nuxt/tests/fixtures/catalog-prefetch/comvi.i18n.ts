import { defineI18nOptions } from "@comvi/nuxt/i18n";

// The loader the documentation shows: one dynamic import per locale and namespace.
const catalogs = {
  "default/en": () => import("./locales/en.json"),
  "default/uk": () => import("./locales/uk.json"),
  "default/ar": () => import("./locales/ar.json"),
  "account/en": () => import("./locales/account/en.json"),
  "account/uk": () => import("./locales/account/uk.json"),
  "account/ar": () => import("./locales/account/ar.json"),
};

export default defineI18nOptions(() => ({
  loader: async (locale, ns) =>
    (await catalogs[`${ns}/${locale}` as keyof typeof catalogs]()).default,
  // A dynamic import that is not a catalog: it keeps Nuxt's prefetch.
  onError: (error) => void import("./report").then((m) => m.report(error)),
}));
