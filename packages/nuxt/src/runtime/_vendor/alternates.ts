// GENERATED from packages/locale-routing/src/alternates.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { outsideI18n, type CompiledPathnames, type LocaleParams, type PageRef } from "./pathnames";
import { finishUrl, pageUrl, type DestOf, type RoutingShape } from "./url";

/** A page's SEO URLs (design note A.4). `canonical` is optional: a page disabled in the locale has none. */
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

/**
 * The alternates of a page identity (5.3): each locale's {@link pageUrl} for SEO (no query,
 * no hash), through {@link collectAlternates}. A locale where the page is `false` (or whose
 * URL there is another page's) is left out; `{}` in such a locale, and for a page outside
 * i18n (its one URL is not localized). `values`: translated parameter values (5.2), so
 * hreflang and canonical name each locale's own slug. `destOf` (D1, the domains plugin's): each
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
  return outsideI18n(c, ref.key)
    ? {}
    : collectAlternates(
        routing.locales,
        routing.defaultLocale,
        locale,
        langs,
        (l) =>
          pageUrl(c, routing, ref, l, { op: 2, values, dest: destOf && destOf(l, 2) }) || undefined,
      );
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
  return collectAlternates(routing.locales, routing.defaultLocale, locale, langs, (l) =>
    finishUrl(routing, path, l, { op: 2, dest: destOf && destOf(l, 2) }),
  );
}
