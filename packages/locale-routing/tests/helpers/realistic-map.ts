import type { PathnamesMap } from "../../src/index";

/** A seeded generator of realistic maps: ~80 % literal pages, ~15 % one `[param]`, ~5 % a catch-all. */
export function realisticMap(pages: number, localeCount: number, seed = 1) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const locales = ["en", ...Array.from({ length: localeCount - 1 }, (_, i) => `l${i + 1}`)];
  const map: Record<string, Record<string, string>> = {};
  const translate = (path: string, locale: string) =>
    path
      .split("/")
      .map((s) => (s && !s.startsWith("[") ? `${s}-${locale}` : s))
      .join("/");
  for (let i = 0; i < pages; i++) {
    const r = rng();
    // distinct first segments mostly; a third of the literal pages share ten sections
    const key =
      r < 0.8
        ? rng() < 0.33
          ? `/sec${i % 10}/p${i}`
          : `/p${i}`
        : r < 0.95
          ? `/c${i}/[id]`
          : `/d${i}/[...rest]`;
    const values: Record<string, string> = {};
    for (const locale of locales.slice(1)) if (rng() < 0.6) values[locale] = translate(key, locale);
    map[key] = values;
    // every 20th page: an untranslated list page with a literal sibling (records that meet)
    if (i % 20 === 0) {
      map[`/n${i}/[id]`] = {};
      map[`/n${i}/latest`] = {};
    }
  }
  return { locales, map: map as PathnamesMap };
}
