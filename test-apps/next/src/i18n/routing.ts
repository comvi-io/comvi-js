import { defineRouting } from "@comvi/next";

/**
 * Plain data shared by the middleware (Edge), the server helper and the browser: the URL rules
 * and the options both instances must agree on. No loader, nothing that needs a runtime.
 */
export const routing = defineRouting({
  locales: ["en", "de", "fr", "es", "uk", "ar"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  // Readable slugs (routing contract 2.3): links and redirects carry them encoded.
  pathnames: { "/later": { uk: "/пізніше", de: "/später" } },
});

export const options = { fallbackLocale: "en" };
