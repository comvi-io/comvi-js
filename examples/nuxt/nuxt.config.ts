import { defineNuxtConfig } from "nuxt/config";

export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  srcDir: "src/",
  compatibilityDate: "2026-12-01",

  runtimeConfig: {
    public: {
      // Empty: the app uses the bundled catalogs. NUXT_PUBLIC_COMVI_CDN_URL
      // fills it at runtime, and `src/comvi.i18n.ts` switches to the CDN.
      comviCdnUrl: "",
      // Your site's address, for the canonical and hreflang links: NUXT_PUBLIC_SITE_URL
      // fills it at runtime.
      siteUrl: "http://localhost:3000",
    },
  },

  comvi: {
    defaultLocale: "en",
    // No `dir` needed: the module derives it from the code, so `ar` gets
    // <html dir="rtl"> on its own.
    locales: [
      { code: "en", name: "English" },
      { code: "uk", name: "Українська" },
      { code: "de", name: "Deutsch" },
      { code: "ar", name: "العربية" },
    ],
    // Every URL carries its locale (/en, /uk/about), so each language is a
    // real, shareable, crawlable address.
    localePrefix: "always",
    // A key missing in one language shows the English text, never the key.
    fallbackLocale: "en",
    // The server and the browser format dates in one zone.
    timeZone: "UTC",
    // The catalogs: `<locale>.json` and `<namespace>/<locale>.json`. Each file is its
    // own chunk, loaded the first time a page needs it.
    catalogs: { dir: "./src/locales" },
    // Writes the declaration that makes `t()` check keys and parameters, from the
    // English catalogs, before `nuxt dev`, `nuxt typecheck` and `nuxt build`.
    types: { from: "./src/locales" },
  },
});
