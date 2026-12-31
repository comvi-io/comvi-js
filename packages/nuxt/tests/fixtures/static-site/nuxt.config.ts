/**
 * The fixture of `static-site.build.test.ts`: three locales, a translated page (`/pricing`) and a
 * translated page with a parameter (`/blog/[slug]`). The setup is chosen by the environment.
 */
const always = process.env.STATIC_MODE === "always";

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  telemetry: false,
  devtools: { enabled: false },
  modules: ["../../../dist/module.mjs"],
  srcDir: "app/",
  buildDir: process.env.STATIC_DIR + "/.nuxt",
  nitro: { output: { dir: process.env.STATIC_DIR + "/.output" } },
  app: { baseURL: process.env.STATIC_BASE ?? "/" },
  comvi: {
    defaultLocale: "en",
    locales: ["en", "de", "pt-BR"],
    timeZone: "UTC",
    localePrefix: always ? "always" : "as-needed",
    localePrefixes: { "pt-BR": "/br" },
    trailingSlash: always ? true : undefined,
    catalogs: { dir: "locales" },
    pathnames: { "/pricing": { de: "/preise" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
  },
});
