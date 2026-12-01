import { defineRouting } from "@comvi/next";

/**
 * Plain data shared by the middleware (Edge), the server helper and the browser: the URL rules
 * and the options both instances must agree on. No loader, nothing that needs a runtime.
 */
export const routing = defineRouting({
  locales: ["en", "de", "fr", "es", "uk", "ar"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: {
    // Readable slugs (routing contract 2.3): links and redirects carry them encoded.
    "/later": { uk: "/пізніше", de: "/später" },
    // The localized-pathnames fixture (`app/[locale]/p`): a literal page, a `[slug]` page with
    // a static sibling, a `[...path]` page, and the canonical owner (`/p/news/sale` is its own
    // page, not the news item `sale`).
    "/p/about": { de: "/p/ueber-uns" },
    "/p/blog/[slug]": { de: "/p/artikel/[slug]" },
    "/p/blog/new": { de: "/p/artikel/neu" },
    "/p/docs/[...path]": { de: "/p/doku/[...path]" },
    "/p/news/[id]": { de: "/p/neu/[id]" },
    "/p/news/sale": { de: "/p/rabatt" },
    // A root catch-all page, listed with `{}`: Next's file router sees it, the map must too.
    "/[...slug]": {},
  },
});

export const options = { fallbackLocale: "en" };
