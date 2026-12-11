// GENERATED from packages/locale-routing/src/alternates.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import {
  outsideI18n,
  slugLocale,
  type CompiledPathnames,
  type LocaleParams,
  type PageRef,
} from "./pathnames";
import { finishUrl, localeOf, pageUrl, prefixAt, type DestOf, type RoutingShape } from "./url";

/** A page's SEO URLs. `canonical` is optional: a page disabled in the locale has none. */
export interface Alternates {
  canonical?: string;
  languages?: Record<string, string>;
}

/**
 * Adapters call {@link alternatesOf}. This is its URL-agnostic step, exported for an adapter
 * that must finish each URL itself (an absolute base): `urlOf` must then be `pageUrl` or
 * `formatUrl` with `op: 2`, which give `""` (→ `undefined`) for a page outside i18n and a
 * locale where the page has no URL, so both ways give the same answer.
 *
 * The alternates of one page in `locale`. `urlOf` is the page's SEO URL in a locale,
 * `undefined` where the page is disabled; it is called once per locale. A page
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

/**
 * The alternates of a page identity: each locale's {@link pageUrl} for SEO (no query,
 * no hash), through {@link collectAlternates}. A locale where the page is `false` (or whose
 * URL there is another page's) is left out; `{}` in such a locale, and for a page outside
 * i18n (its one URL is not localized). `values`: translated parameter values, so
 * hreflang and canonical name each locale's own slug. `destOf` (the domains plugin's): each
 * locale's URL on its home domain, absolute; `x-default` is then the top default's home URL.
 */
export function alternatesOf(
  c: CompiledPathnames,
  routing: RoutingShape & { readonly locales: readonly string[] },
  ref: PageRef,
  locale: string,
  langs: boolean,
  values?: LocaleParams,
  destOf?: DestOf,
): Alternates {
  if (outsideI18n(c, ref.key)) return {};
  return valueOwners(
    oneLocalePerUrl(
      collectAlternates(
        routing.locales,
        routing.defaultLocale,
        locale,
        langs,
        (l) =>
          pageUrl(c, routing, ref, l, { op: 2, values, dest: destOf && destOf(l, 2) }) || undefined,
      ),
      destOf,
    ),
    c,
    routing,
    ref,
    values,
    destOf,
  );
}

/**
 * Under `never` with domains, translated parameter VALUES give a locale a URL of its own
 * that no request reads back in it: the unprefixed URL selects the domain's default, or the
 * locale a translated LITERAL slug names. So the locales that keep an hreflang
 * are the ones that own their URL WITHOUT values ({@link oneLocalePerUrl}); the rest are left
 * out. Anything else: as given.
 */
export function valueOwners(
  alternates: Alternates,
  c: CompiledPathnames,
  routing: RoutingShape & { readonly locales: readonly string[] },
  ref: PageRef,
  values: LocaleParams | undefined,
  destOf: DestOf | undefined,
): Alternates {
  const languages = alternates.languages;
  // the locales whose SEO URL is on a domain under `never` (a domain's own mode included)
  const never = (l: string) => !!destOf && (destOf(l, 2).m || routing.localePrefix) === "never";
  if (!values || !destOf || !languages || !routing.locales.some(never)) return alternates;
  // Each locale's own URL without values, per locale: no canonical (or default URL) is needed.
  const own: Record<string, string> = {};
  for (const l of routing.locales) {
    const url = pageUrl(c, routing, ref, l, { op: 2, dest: destOf(l, 2) });
    if (url) own[l] = url;
  }
  const plain = oneLocalePerUrl({ languages: own }, destOf).languages!;
  const kept: Record<string, string> = {};
  for (const [l, url] of Object.entries(languages)) {
    // A domain's own default reads its unprefixed URL back in itself, unless a translated
    // literal slug names another locale there.
    const home = destOf(l, 2);
    const slug = home.d === l && slugLocale(c, url.slice((home.o || "").length) || "/");
    if (
      l === "x-default" ||
      !never(l) ||
      plain[l] !== undefined ||
      (home.d === l && (!slug || slug === l))
    )
      kept[l] = url;
  }
  return { ...alternates, languages: kept };
}

/**
 * One hreflang per URL: with domains (`destOf`) under `never`, two locales whose home
 * is one domain share its unprefixed URL; two hreflang values for one URL is invalid markup, so
 * that URL keeps only the locale that is the domain's default (else the first listed). Canonical
 * and `x-default` are unchanged. Without `destOf`: as given.
 */
export function oneLocalePerUrl(alternates: Alternates, destOf?: DestOf): Alternates {
  const languages = alternates.languages;
  if (!destOf || !languages) return alternates;
  const owner = new Map<string, string>();
  for (const [l, url] of Object.entries(languages))
    if (l !== "x-default" && (!owner.has(url) || destOf(l, 2).d === l)) owner.set(url, l);
  const kept: Record<string, string> = {};
  for (const [l, url] of Object.entries(languages))
    if (l === "x-default" || owner.get(url) === l) kept[l] = url;
  return { ...alternates, languages: kept };
}

/**
 * The alternates of a path off the map (or of an app without `pathnames`): the same path in
 * every locale, each finished for SEO ({@link finishUrl} `op` 2, on its home with `destOf`).
 */
export function pathAlternates(
  routing: RoutingShape & { readonly locales: readonly string[] },
  path: string,
  locale: string,
  langs: boolean,
  destOf?: DestOf,
): Alternates {
  // The locale-code rule of `pageUrl`: a path whose first segment is a locale's prefix has no
  // URL where it would go unprefixed (the middleware would read that segment as the prefix).
  const first = localeOf(path.split("/")[1] || "", routing.locales, routing.localePrefixes);
  return oneLocalePerUrl(
    collectAlternates(routing.locales, routing.defaultLocale, locale, langs, (l) => {
      const dest = destOf && destOf(l, 2);
      return first !== undefined && prefixAt(routing, l, dest) !== 1
        ? undefined
        : finishUrl(routing, path, l, { op: 2, dest });
    }),
    destOf,
  );
}
