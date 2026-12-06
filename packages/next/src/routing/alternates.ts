import {
  collectAlternates,
  compilePathnames,
  hasPrefixes,
  oneLocalePerUrl,
  routingDest,
  splitPathAndSuffix,
  templateRef,
  type PathnamesMap,
  type PluginRouting,
} from "@comvi/locale-routing";
import { basePath, helperProtocol } from "./headers";
import type { GetPathnameOptions } from "./defineRouting";
import type { HrefPathname, LocaleParamsValue, Routing } from "./types";
import { hrefOf, isExternalObject, isNoUrl, objectParts, templateKey } from "./utils";
import { alternatesWith, pageAlternates } from "./engine";
import { unusableLocales } from "./switch";

declare const __DEV__: boolean;

/** The `alternates` value of a page's metadata: paths, resolved by Next against `metadataBase`. */
export interface Alternates {
  /** The page's URL in this locale; absent when the page has none there (a locale switched off with `false`, a page outside i18n, or its URL there is another page's). */
  canonical?: string;
  /** One path per locale plus `x-default` (the default locale's); absent with `localePrefix: "never"`. */
  languages?: Record<string, string>;
}

/**
 * The `alternates` of a page for `generateMetadata`: its canonical URL in this
 * locale and, per locale, the hreflang URL. Every path is what `getPathname`
 * returns for that locale, without the query and the hash. `href` is the page's
 * canonical path with concrete values (`/blog/hello` for `/blog/[slug]`); another
 * locale's path is read as its page only when it has no parameters and exactly one page
 * has it (`/ueber-uns`), never a pattern (`/artikel/hello`: use the key). An external,
 * `?`/`#`-only or relative href has no alternates: `{}` (a development warning). Returns
 * paths: set `metadataBase` in the root layout, or Next leaves them relative. An unknown
 * `locale` warns and is not rejected: validate it first.
 *
 * @example
 * ```typescript
 * export async function generateMetadata({ params }) {
 *   const { locale } = await params;
 *   if (!hasLocale(routing.locales, locale)) notFound();
 *   return { alternates: getAlternates(routing, { locale, href: '/admin' }) };
 * }
 * ```
 */
export function getAlternates<T extends string, K extends HrefPathname = string>(
  routing: Routing<T>,
  { locale, href, params }: AlternatesOptions<K, T>,
): Alternates {
  const { locales, localePrefix } = routing;
  if (!locales.includes(locale as T)) {
    console.warn(
      `[@comvi/next] getAlternates: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
    );
  }
  // With domains every locale's SEO URL is on its home, absolute (`x-default` the top
  // default's home), and hreflang exists under `never` too (one URL per home)
  const destOf = routingDest(
    routing as unknown as PluginRouting,
    undefined,
    helperProtocol(),
    basePath(),
  );
  const langs = hasPrefixes(localePrefix) || !!destOf;
  // `""` is "no URL": a page with no URL has no alternates.
  if (isNoUrl(href)) return {};
  // A template: the page by its key, its parameters from `params`.
  if (typeof href !== "string") {
    // An object with an origin is another site's URL: no page here, no alternates.
    if (isExternalObject(href)) return {};
    // The one normalization of an object href; a template only for a
    // bracketed key of the map.
    const { pathname } = objectParts(href);
    const key = templateKey(routing, href);
    if (key === undefined) return getAlternates(routing, { locale, href: pathname, params });
    const compiled = compilePathnames(routing.pathnames as PathnamesMap, false)!;
    const found = alternatesWith(
      routing,
      compiled,
      templateRef(compiled, key, href.params || {}),
      locale,
      langs,
      params,
      destOf,
    );
    // One trailing slash, as written (what `getPathname` keeps).
    return key !== pathname ? withSlash(found) : found;
  }
  // Not a path of this app (an external URL, a protocol-relative `//host/…`, a `?`/`#`-only or
  // relative href): no page, so no alternates.
  if ((!/^[/\\]/.test(href) && href !== "") || href.startsWith("//")) {
    if (__DEV__)
      console.warn(
        "[@comvi/next] getAlternates: the href is not a path of this app (one that starts with a single `/`); it has no alternates.",
      );
    return {};
  }
  // A page the map knows: the core's alternates of its identity (a page outside i18n has
  // none, a locale where it has no URL is left out; `params`: translated values).
  // Under `never` there is no hreflang: no URL belongs to one locale for every visitor.
  const found = pageAlternates(routing, href, locale, langs, params, destOf);
  if (found) {
    // One trailing slash, as written (what `getPathname` keeps).
    return /.\/$/.test(splitPathAndSuffix(href).pathname) ? withSlash(found) : found;
  }
  // A path off the map: each locale's SEO URL once (no query, no hash). It has no parameters:
  // a translated value for it is `param_unknown` (thrown in development, the locale left out
  // in production).
  const bad = unusableLocales(undefined, undefined, href, params, false);
  return oneLocalePerUrl(
    collect(routing, locale, langs, (l) =>
      bad.has(l) ? "" : hrefOf(routing, href, l, 2, undefined, destOf),
    ),
    destOf,
  );
}

function withSlash({ canonical, languages }: Alternates): Alternates {
  const slash = (url: string) => (url.endsWith("/") ? url : url + "/");
  return {
    ...(canonical === undefined ? {} : { canonical: slash(canonical) }),
    ...(languages && {
      languages: Object.fromEntries(Object.entries(languages).map(([l, u]) => [l, slash(u)])),
    }),
  };
}

function collect(
  { locales, defaultLocale }: Routing,
  locale: string,
  langs: boolean,
  url: (l: string) => string,
): Alternates {
  return collectAlternates(locales, defaultLocale, locale, langs, (l) => url(l) || undefined);
}

/**
 * The options of {@link getAlternates}: `getPathname`'s but `domain` (SEO URLs are always on each
 * locale's home), plus translated parameter values.
 */
export interface AlternatesOptions<
  K extends string = string,
  T extends string = string,
> extends Omit<GetPathnameOptions<K>, "domain"> {
  /**
   * Translated parameter values per locale, the same map
   * `<LocaleParams value>` takes: hreflang and canonical name each locale's own slug.
   */
  params?: LocaleParamsValue<T>;
}
