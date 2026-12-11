import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";

// Built by tests/catalog-prefetch.build.test.ts against this package's `dist/`, into the
// directory it passes in COMVI_FIXTURE_OUT; without it, into Nuxt's default `.nuxt` and `.output`.
const out = process.env.COMVI_FIXTURE_OUT ?? fileURLToPath(new URL(".", import.meta.url));
const pkg = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  telemetry: false,
  modules: [pkg("dist/module.mjs")],
  // The package does not resolve its own name from inside its folder.
  alias: { "@comvi/nuxt/i18n": pkg("dist/runtime/i18n.js") },
  buildDir: join(out, ".nuxt"),
  nitro: {
    output: { dir: join(out, ".output") },
    prerender: { routes: ["/", "/uk", "/ar/account", "/legal"] },
  },
  comvi: {
    locales: ["en", "uk", "ar"],
    defaultLocale: "en",
    fallbackLocale: "en",
    timeZone: "UTC",
  },
});
