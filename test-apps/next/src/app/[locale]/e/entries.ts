import { cache } from "react";

/**
 * COMVI-282 fixture: the "CMS" of `/e/entry/[slug]`. One article under a slug per locale, a
 * counter per slug the e2e reads (`/api/entries`), kept on `globalThis`: pages and route handlers
 * are bundled apart.
 */
const ROWS = [
  { en: "hello", de: "hallo", fr: "bonjour" },
  { en: "world", de: "welt", fr: "monde" },
  { en: "late", de: "spaet", fr: "tard" },
];
type Cms = { asked: Record<string, number> };
export const cms = ((globalThis as { __entries?: Cms }).__entries ??= { asked: {} });

/** React's `cache()`: the page, its metadata and the slot ask once per request. */
export const getEntry = cache(async (raw: string) => {
  const slug = decodeURIComponent(raw);
  cms.asked[slug] = (cms.asked[slug] ?? 0) + 1;
  await new Promise((resolve) => setTimeout(resolve, slug === "late" ? 1500 : 10));
  const row = ROWS.find((r) => Object.values(r).includes(slug));
  if (!row) return undefined;
  return {
    title: slug,
    slugs: { en: { slug: row.en }, de: { slug: row.de }, fr: { slug: row.fr } },
  };
});
