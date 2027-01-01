import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";

// Built by tests/redirect-rules.build.test.ts into COMVI_FIXTURE_OUT, with the redirects of
// COMVI_FIXTURE_RULES (JSON, `routeRules`) and `comvi.pathnames` unless COMVI_FIXTURE_MAP is "off".
// With COMVI_FIXTURE_INLINE the layer `inline` adds a page with a redirect of its own. The names of the app's global route middleware, in the order Nuxt runs them, go to
// `middleware.json` there.
const out = process.env.COMVI_FIXTURE_OUT ?? fileURLToPath(new URL(".", import.meta.url));
const pkg = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  telemetry: false,
  extends: process.env.COMVI_FIXTURE_INLINE ? ["./inline"] : [],
  modules: [pkg("dist/module.mjs")],
  // The package does not resolve its own name from inside its folder.
  alias: { "@comvi/nuxt/i18n": pkg("dist/runtime/i18n.js") },
  buildDir: join(out, ".nuxt"),
  nitro: { output: { dir: join(out, ".output") } },
  routeRules: JSON.parse(process.env.COMVI_FIXTURE_RULES ?? "{}"),
  hooks: {
    "app:templatesGenerated": ({ middleware }) => {
      const names = middleware.filter((entry) => entry.global).map((entry) => entry.name);
      writeFileSync(join(out, "middleware.json"), JSON.stringify(names));
    },
  },
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    ...(process.env.COMVI_FIXTURE_MAP !== "off" && {
      pathnames: { "/pricing": { de: "/preise" } },
    }),
  },
});
