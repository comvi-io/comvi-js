import { cacheLife } from "next/cache";

const GUIDES = [
  { en: "start", uk: "pochatok" },
  { en: "deploy", uk: "vykladka" },
];

/** COMVI-282 fixture: a guide's slug in every locale, from a cached function. */
export async function getGuide(slug: string) {
  "use cache";
  cacheLife("max");
  const row = GUIDES.find((g) => g.en === slug || g.uk === slug);
  return row && { title: slug, slugs: { en: { slug: row.en }, uk: { slug: row.uk } } };
}
