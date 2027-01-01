/**
 * The fixture of `static-site.build.test.ts`: three locales, a translated page (`/pricing`), a
 * translated page with a parameter (`/blog/[slug]`) and a page German does not have (`/about`).
 * The setup is chosen by the environment.
 */
const mode = (process.env.STATIC_MODE ?? "as-needed") as "as-needed" | "always" | "never";

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  telemetry: false,
  devtools: { enabled: false },
  modules: ["../../../dist/module.mjs"],
  srcDir: "app/",
  extends: process.env.STATIC_EDGE ? ["./edge"] : [],
  ssr: !process.env.STATIC_SPA,
  buildDir: process.env.STATIC_DIR + "/.nuxt",
  nitro: { output: { dir: process.env.STATIC_DIR + "/.output" } },
  app: { baseURL: process.env.STATIC_BASE ?? "/" },
  comvi: {
    defaultLocale: "en",
    locales: ["en", "de", "pt-BR"],
    timeZone: "UTC",
    localePrefix: mode,
    localePrefixes: { "pt-BR": "/br" },
    trailingSlash: mode === "always" ? true : undefined,
    catalogs: { dir: "locales" },
    pathnames: {
      "/pricing": { de: "/preise" },
      "/blog/[slug]": { de: "/artikel/[slug]" },
      // (under `never` one URL serves every locale)
      ...(mode !== "never" && { "/about": { de: false as const } }),
    },
  },
});
