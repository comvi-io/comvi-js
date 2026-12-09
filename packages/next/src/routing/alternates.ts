import {
  collectAlternates,
  hasPrefixes,
  oneLocalePerUrl,
  routingDest,
  splitPathAndSuffix,
  templateRef,
  type CompiledPathnames,
  type PluginRouting,
} from "@comvi/locale-routing";
import { basePath, helperProtocol } from "./headers";
import type { GetPathnameOptions } from "./defineRouting";
import type { HrefObject, HrefPathname, LocaleParamsValue, Routing } from "./types";
import { isExternalObject, isNoUrl } from "./utils";
import { alternatesWith, compiledOf, pageAlternates, seoHref, unusableLocales } from "./engine";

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
    // bracketed key of the map. A `?` or `#` in `pathname` is path text, percent-encoded as
    // Next encodes it for `<Link>`, the router and `getPathname`.
    const object = {
      ...href,
      pathname: href.pathname && href.pathname.replace(/[?#]/g, encodeURIComponent),
    };
    const pathname = objectPath(object);
    const key = templateKey(routing, object);
    if (key === undefined) return getAlternates(routing, { locale, href: pathname, params });
    const compiled = compiledOf(routing) as CompiledPathnames;
    let ref;
    try {
      ref = templateRef(
        compiled,
        key,
        __DEV__ ? href.params || {} : (present(href.params) as never),
      );
    } catch (error) {
      // Production: a missing required value is no URL, as `getPathname`'s `""`.
      if (__DEV__) throw error;
      return {};
    }
    const found = alternatesWith(routing, compiled, ref, locale, langs, params, destOf);
    // One trailing slash, as written, where `trailingSlash` is unset (what `getPathname` keeps).
    return key !== pathname && routing.trailingSlash == null ? withSlash(found) : found;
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
    // One trailing slash, as written, where `trailingSlash` is unset (what `getPathname` keeps).
    return routing.trailingSlash == null && /.\/$/.test(splitPathAndSuffix(href).pathname)
      ? withSlash(found)
      : found;
  }
  // A path off the map: each locale's SEO URL once (no query, no hash). It has no parameters:
  // a translated value for it is `param_unknown` (thrown in development, the locale left out
  // in production).
  const bad = unusableLocales(undefined, undefined, href, params);
  return oneLocalePerUrl(
    collect(routing, locale, langs, (l) => (bad.has(l) ? "" : seoHref(routing, href, l, destOf))),
    destOf,
  );
}

/**
 * Production's template `params`, as the link encoder reads them: an empty or `.`/`..` segment
 * (development's `param_value`) leaves its parameter out, as a missing value.
 */
function present(params: object | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [n, v] of Object.entries(params || {}))
    if (![v].flat().some((x) => x === "" || x === "." || x === "..")) out[n] = v;
  return out;
}

/**
 * The path of an object href: its `pathname` without its own `?`/`#` part (only the end of the
 * WHOLE href is trimmed, as a URL parser trims its input: before an appended query or hash the
 * pathname's own last characters are inside the URL).
 */
function objectPath(href: {
  pathname?: string | null;
  query?: HrefObject["query"];
  search?: string | null;
  hash?: string | null;
}): string {
  const query = href.query;
  const follows =
    (query != null
      ? typeof query === "string"
        ? !!query.replace(/^\?/, "")
        : Object.values(query).some((v) =>
            (Array.isArray(v) ? v : [v]).some((x) => x !== undefined && x !== null),
          )
      : typeof href.search === "string" && !!href.search.replace(/^\?/, "")) || !!href.hash;
  return splitPathAndSuffix((href.pathname || "") + (follows ? "#x" : "")).pathname;
}

/**
 * The template key of an object href: its `pathname`, the suffix and one trailing slash off,
 * when that is a KEY of `pathnames` with a bracket. Anything else is a concrete path, brackets
 * included, and an app without `pathnames` has no templates; a development build warns once for
 * a bracketed pathname that is not a key.
 */
const warned = new Set<string>();
function templateKey(routing: Routing, href: { pathname?: string | null }): string | undefined {
  if (typeof href.pathname !== "string" || !href.pathname.includes("[")) return;
  const { pathname } = splitPathAndSuffix(href.pathname);
  const key = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const map = routing.pathnames;
  if (map && key.includes("[") && Object.prototype.hasOwnProperty.call(map, key)) return key;
  if (__DEV__ && !warned.has(`[${pathname}`)) {
    warned.add(`[${pathname}`);
    console.warn(
      `[@comvi/next] \`pathname\` "${pathname}" is not a key of \`pathnames\`: treated as a literal path.`,
    );
  }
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
