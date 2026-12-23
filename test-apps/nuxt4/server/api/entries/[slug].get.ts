// The "CMS" of `/entry/[slug]`, with a counter per slug: `?asked` reads it (and asks nothing).
const ROWS = [
  { en: "hello", de: "hallo", uk: "pryvit" },
  { en: "world", de: "welt", uk: "svit" },
  { en: "slow", de: "langsam", uk: "povilno" },
];
const asked: Record<string, number> = {};

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, "slug")!;
  if ("asked" in getQuery(event)) return asked[slug] ?? 0;
  asked[slug] = (asked[slug] ?? 0) + 1;
  await new Promise((resolve) => setTimeout(resolve, slug === "slow" ? 800 : 10));
  const row = ROWS.find((r) => Object.values(r).includes(slug));
  if (!row) throw createError({ statusCode: 404 });
  return {
    title: `${slug} ${asked[slug]}`,
    slugs: Object.fromEntries(Object.entries(row).map(([l, s]) => [l, { slug: s }])),
  };
});
