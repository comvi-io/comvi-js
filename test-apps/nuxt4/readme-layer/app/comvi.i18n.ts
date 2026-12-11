import { defineI18nOptions } from "@comvi/nuxt/i18n";

// The README's Setup form: one static import per catalog (the stand's catalogs live in
// test-apps/locales: `<locale>.json` is `default`, `<ns>/<locale>.json` the others).
const catalogs = {
  "default/en": () => import("../../../locales/en.json"),
  "default/de": () => import("../../../locales/de.json"),
  "default/uk": () => import("../../../locales/uk.json"),
  "admin/en": () => import("../../../locales/admin/en.json"),
  "admin/de": () => import("../../../locales/admin/de.json"),
  "admin/uk": () => import("../../../locales/admin/uk.json"),
};

export default defineI18nOptions(() => ({
  loader: async (locale, ns) =>
    (await catalogs[`${ns}/${locale}` as keyof typeof catalogs]()).default,
}));
