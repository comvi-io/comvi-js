import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";

// Built by tests/sitemap.build.test.ts into COMVI_FIXTURE_OUT, the routing mode from
// COMVI_FIXTURE_MODE ("always", "as-needed" or "domains") and the sitemap's way from
// COMVI_FIXTURE_SITEMAP: "prerender" (the pages are prerendered and Nuxt Sitemap has no
// options), "source" (server-rendered pages and the source in server/api/__sitemap__) or "none"
// (server-rendered pages and no options).
const out = process.env.COMVI_FIXTURE_OUT ?? fileURLToPath(new URL(".", import.meta.url));
const mode = process.env.COMVI_FIXTURE_MODE ?? "as-needed";
const sitemap = process.env.COMVI_FIXTURE_SITEMAP ?? "prerender";
const pkg = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  telemetry: false,
  modules: [pkg("dist/module.mjs"), "@nuxtjs/sitemap"],
  // The package does not resolve its own name from inside its folder.
  alias: { "@comvi/nuxt/i18n": pkg("dist/runtime/i18n.js") },
  buildDir: join(out, ".nuxt"),
  site: { url: "https://example.com" },
  sitemap:
    sitemap === "source"
      ? {
          excludeAppSources: true,
          sources: [
            mode === "domains" ? "/api/__sitemap__/pages-domains" : "/api/__sitemap__/pages",
          ],
        }
      : {},
  nitro: {
    output: { dir: join(out, ".output") },
    // Each locale's home; the crawler finds the rest through the links.
    prerender:
      sitemap === "prerender"
        ? {
            routes: mode === "always" ? ["/en", "/de", "/fr"] : ["/", "/de", "/fr"],
            crawlLinks: true,
          }
        : {},
  },
  comvi: {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    timeZone: "UTC",
    localePrefix: mode === "always" ? "always" : "as-needed",
    ...(mode === "domains" && {
      domains: [
        { domain: "example.com", defaultLocale: "en", locales: ["en", "fr"] },
        { domain: "example.de", defaultLocale: "de", locales: ["de"] },
      ],
    }),
    pathnames: {
      "/about": { de: "/ueber-uns", fr: "/a-propos" },
      "/pricing": { fr: false },
      "/blog/[slug]": { de: "/artikel/[slug]" },
    },
  },
});
