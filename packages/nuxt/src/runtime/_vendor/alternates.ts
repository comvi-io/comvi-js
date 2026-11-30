// GENERATED from packages/locale-routing/src/alternates.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/** A page's SEO URLs (design note A.4). `canonical` is optional: a page disabled in the locale has none. */
export interface Alternates {
  canonical?: string;
  languages?: Record<string, string>;
}

/**
 * The alternates of one page in `locale`. `urlOf` is the page's SEO URL in a locale,
 * `undefined` where the page is disabled (C1); it is called once per locale. A page
 * disabled in `locale` gives `{}`; a disabled locale is left out; `x-default` is the
 * default locale's URL, left out when that is disabled. `langs`: emit `languages`
 * (false under `never` without domains, where one URL serves every locale). The core
 * does not read the mode: the caller decides.
 */
export function collectAlternates(
  locales: readonly string[],
  defaultLocale: string,
  locale: string,
  langs: boolean,
  urlOf: (locale: string) => string | undefined,
): Alternates {
  if (!langs) {
    const canonical = urlOf(locale);
    return canonical === undefined ? {} : { canonical };
  }
  const languages: Record<string, string> = {};
  for (const l of locales) {
    const url = urlOf(l);
    if (url !== undefined) languages[l] = url;
  }
  const canonical = locales.includes(locale) ? languages[locale] : urlOf(locale);
  if (canonical === undefined) return {};
  const fallback = languages[defaultLocale];
  if (fallback !== undefined) languages["x-default"] = fallback;
  return { canonical, languages };
}
