import { defineRouting } from "@comvi/next";

// A map whose page is the dynamic segment without `generateStaticParams`: with `pathnames` the
// provider renders the cookie rule's client component, which must not break this prerender.
export const routing = defineRouting({
  locales: ["en", "uk"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": {}, "/guide/[slug]": {} },
});
