import { defineRouting } from "@comvi/next";

/**
 * Plain data shared by the middleware (Edge), the server helper and the browser: the URL rules
 * and the options both instances must agree on. No loader, nothing that needs a runtime.
 */
export const routing = defineRouting({
  // Lot D2 (5.7): the variant build (`COMVI_E2E_D2`, next.config `trailingSlash: true` and a
  // `basePath`) and the mismatch fixture (`COMVI_E2E_SLASH_MISMATCH`, next.config default: the
  // build must fail with `slash_mismatch`).
  ...((process.env.NEXT_PUBLIC_COMVI_E2E_D2 === "1" ||
    process.env.COMVI_E2E_SLASH_MISMATCH === "1") && { trailingSlash: true }),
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
    // A page file at another locale's translated pattern path, listed with `{}`: its literal
    // record outranks the pattern, so `/de/p/artikel/help` is this file, not the blog page.
    "/p/artikel/help": {},
    "/p/docs/[...path]": { de: "/p/doku/[...path]" },
    "/p/news/[id]": { de: "/p/neu/[id]" },
    "/p/news/sale": { de: "/p/rabatt" },
    // A slug with a dot: the middleware sees it through the matcher's `/:locale/p/:path*`.
    "/p/readme": { de: "/p/liesmich.json" },
    // Displaced keys: `/p/x/old` is `/p/alt` in German, and `/p/x/[id]` is the German record
    // of another page (fix round C1: what `usePathname` gives on the server after a rewrite).
    "/p/x/old": { de: "/p/alt" },
    "/p/x/dyn": { de: "/p/alt-dyn" },
    "/p/arch/[id]": { de: "/p/x/[id]" },
    // Lot C1 (5.3, 5.2): a page outside i18n (`app/outside`, its own root layout outside
    // `[locale]`), a page switched off in German, and a page whose slug is translated by the
    // page itself (`<LocaleParams>`).
    "/outside": false,
    "/p/only": { de: false, fr: "/p/seulement" },
    "/p/post/[slug]": { de: "/p/beitrag/[slug]" },
    // COMVI-282: a header's switcher in a parallel route, inside `<LocaleParams>`.
    "/e": {},
    "/e/entry/[slug]": { de: "/e/eintrag/[slug]" },
    "/e/tag/[slug]": { de: "/e/stichwort/[slug]" },
    "/e/plain": {},
    // The client's cookie rule (a navigation between two locales of one page is a switch): a
    // page without a German URL whose slug the page translates, and a page switched off in the
    // default locale (a visitor-dependent 404 under `redirectOn: "all"`, never publicly cached).
    "/p/story/[slug]": { de: false },
    "/p/noen": { en: false },
    // `app/[locale]/[...slug]` (a root catch-all) is deliberately NOT listed: unlisted it serves
    // the paths nothing else answers, and another locale's slug still redirects. And
    // `app/[locale]/p/blog/unlisted` is a page file the map does not know (pinned in 12).
    // A shape error for the `next build` gate (`COMVI_E2E_BAD_MAP`, run.mjs).
    ...(process.env.COMVI_E2E_BAD_MAP === "1" && { "/p/bad/[a]/[b]": { de: "/p/bad/[b]/[a]" } }),
  },
});

export const options = { fallbackLocale: "en" };
