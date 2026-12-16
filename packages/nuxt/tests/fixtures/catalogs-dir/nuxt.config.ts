import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";

// Built by tests/catalogs-dir.build.test.ts against this package's `dist/`, into the directory
// it passes in COMVI_FIXTURE_OUT; without it, into Nuxt's default `.nuxt` and `.output`.
// No `comvi.i18n.ts`: the module's loader over `i18n/locales` is the app's only loader.
const out = process.env.COMVI_FIXTURE_OUT ?? fileURLToPath(new URL(".", import.meta.url));
const pkg = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  telemetry: false,
  modules: [pkg("dist/module.mjs")],
  buildDir: join(out, ".nuxt"),
  nitro: {
    output: { dir: join(out, ".output") },
    prerender: { routes: ["/", "/uk", "/account", "/uk/account", "/api/title"] },
  },
  comvi: {
    locales: ["en", "uk"],
    defaultLocale: "en",
    fallbackLocale: "en",
    timeZone: "UTC",
    catalogs: { dir: "./i18n/locales" },
  },
});
