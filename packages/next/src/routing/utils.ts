import type { UrlObject } from "url";
import {
  canonicalOf,
  cleanPath,
  collectAlternates,
  compilePathnames,
  enabledIn,
  oneLocalePerUrl,
  valueOwners,
  outsideI18n,
  formatUrl,
  routingDest,
  type PluginRouting,
  extractLocaleFromPath,
  localizedRef,
  pageUrl,
  resolveHref,
  routingError,
  suffixFor,
  unprefixedLocales,
  templateRef,
  resolvePath,
  slugLocale,
  splitPathAndSuffix,
  toCanonical,
  splitLocalePrefix,
  stripLocalePrefix as stripLocalePrefixShared,
  type CompiledPathnames,
  type PageRef,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { Href, HrefObject, LocaleParamsValue, Routing } from "./types";
import type { DestOf } from "./context";
import { basePath, helperProtocol } from "./headers";

declare const __DEV__: boolean;

/**
 * A URL a producer made absolute for another domain, from an href that was a path: the
 * navigation is a full one (a plain `<a>`, `location.assign`), never prefetched, and writes no
 * cookie (the destination's middleware does).
 */
export const crossDomain = (url: string, href: unknown): boolean =>
  isExternalHref(url) &&
  !(typeof href === "string" ? isExternalHref(href) : isExternalObject(href));

const isExternalHref = (href: string): boolean => {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
};

const isRelativeFragmentOrQuery = (href: string): boolean => {
  return href.startsWith("#") || href.startsWith("?");
};

const normalizePath = (path: string): string => {
  if (!path) return "/";
  return path.startsWith("/") ? path : `/${path}`;
};

/**
 * The locale an unprefixed path names under `localePrefix: "never"`: the one
 * locale whose `pathnames` value it is. A path that is a page's key, or a slug
 * two locales share, names none.
 */
export const getSlugLocale = (pathname: string, routing: Routing): string | undefined => {
  const compiled = compilePathnames(routing.pathnames as PathnamesMap, false);
  return compiled && slugLocale(compiled, normalizePath(pathname));
};

/**
 * Re-exported for this package's own routing seam (middleware, hooks) and its
 * tests. Written as an ANNOTATED alias rather than `export { stripLocalePrefix }`
 * because a re-exported imported binding makes tsc name its origin in the
 * emitted `utils.d.ts` — and the shared locale-routing package is
 * private to this repository, so a published declaration may not name it. The type is
 * what keeps the declaration self-contained; the alias itself adds no call frame.
 */
export const stripLocalePrefix: (
  pathname: string,
  locales: readonly string[],
  prefixes?: Readonly<Record<string, string>>,
) => string = stripLocalePrefixShared;

/**
 * The page's path without the locale: the browser's `pathname` (the locale's prefix) or Next's
 * INTERNAL path of a prerendered page, whose first segment is the locale's CODE (`/[locale]`;
 * with a custom prefix the code is no prefix of the public URL). Every reader of the current
 * page's path (`usePathname`, `useSwitchLocalePath`, `<LocaleParams>`) goes through this, so
 * the server HTML of a static page and the browser agree.
 */
export function pathWithoutLocale(routing: Routing, pathname: string, locale: string): string {
  const { locale: named, rest } = splitLocalePrefix(
    pathname,
    routing.locales,
    routing.localePrefixes,
  );
  return named === undefined ? splitLocalePrefix(pathname, [locale]).rest : rest;
}

export const getCanonicalPathname = (
  pathname: string,
  routing: Routing,
  preferredLocale?: string,
): string => {
  // The table of the routing rules (the shared core), on one encoded form.
  const normalizedPath = normalizePath(pathname);
  return toCanonical(
    compilePathnames(routing.pathnames as PathnamesMap, false),
    normalizedPath,
    preferredLocale ?? "",
  );
};

/**
 * The destinations of a server helper (`getPathname`, `redirect`) for the request's host `domain`:
 * with a CONFIGURED domain, the domain's (relative where it serves the locale); without
 * one, or with another host, each locale's HOME, absolute (always the right language: a
 * relative URL would be read by whatever host the page is on). `undefined` without domains. A
 * development build warns once for a host that is no configured domain.
 */
export function helperDestOf(routing: Routing, domain: string | undefined): DestOf | undefined {
  const shape = routing as unknown as PluginRouting;
  const known = domain
    ? (routing.domains || []).find((d) => d.domain.toLowerCase() === domain.toLowerCase())
    : undefined;
  const destOf = routingDest(shape, known && known.domain, helperProtocol(), basePath());
  if (!destOf || known) return destOf;
  if (__DEV__ && domain && !warned.has(`domain\n${domain}`)) {
    warned.add(`domain\n${domain}`);
    console.warn(
      "[@comvi/next] The `domain` given is not a configured domain: the URL is the locale's home, absolute.",
    );
  }
  return (locale) => destOf(locale, 2);
}

/** Development only: the hrefs already warned about (once each). */
const warned = new Set<string>();

/**
 * THE navigation helper: an href the app wrote, as the URL of the page in
 * `locale`. `<Link>`, the router, `getPathname` and `getAlternates` all localize through it,
 * so they agree on every href:
 *
 * - an external URL, a `?`/`#`-only href and a relative path (`about`, `./x`, `../x`) are
 *   returned unchanged: the browser resolves a relative one against the current, already
 *   localized URL (next-intl `isLocalizableHref`, next-intl@4.16.2 `src/shared/utils.tsx`);
 * - a leading configured locale code is the app's spelling of a locale, not a path segment,
 *   and is stripped (`/en/about` in `de` is `/de/ueber-uns`); then dot segments are resolved
 *   and, after that, a leading run of `/` and `\` is one `/` (the core's `cleanPath`), all
 *   before the prefix is added;
 * - a path the map knows (a key, or a parameter-less slug of exactly one page in any
 *   locale) becomes the page's path in `locale`; any other path goes as written. A string
 *   href is concrete text: brackets in it are literal characters, never a template;
 * - then the prefix of the mode (of `routing`, which a switch passes with every locale
 *   prefixed), and the query and the hash by the operation (`op` 2, SEO: dropped).
 */
export function hrefOf(
  routing: Routing,
  href: string,
  locale: string,
  op?: 0 | 1 | 2,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): string {
  const written = appPath(routing, href);
  if (!written) return href;
  const { path, suffix, compiled, prefix } = written;
  // The destination of the URL (this domain, relative; another, absolute on it)
  const dest = destOf && destOf(locale, op || 0);
  if (compiled && !resolveHref(compiled, path)) {
    // A path written with a locale's prefix is first read in THAT locale, as the middleware
    // reads it (`/de/artikel/hallo` is the blog page in any locale, e.g. a switch URL from
    // `useSwitchLocalePath` handed to `<Link locale>`).
    const found = prefix && resolvePath(compiled, path, prefix);
    if (found && found.t === 0) {
      const url = pageUrl(compiled, routing, found, locale, {
        op,
        values,
        slash: path.length > 1 && path.endsWith("/"),
        dest,
      });
      return url && url + suffixFor(suffix, op || 0, undefined, locale);
    }
    if (__DEV__) warnForeignPattern(compiled, routing, path);
  }
  return formatUrl(
    compiled,
    routing,
    path + suffix,
    locale,
    op || values || dest ? { op, values, dest } : undefined,
  );
}

/**
 * A template href: `key` names the page, `params` (decoded values)
 * fill it, each encoded once per segment; its URL in `locale`, `""` where the page has none,
 * then `suffix` by the operation (dropped for SEO). A missing or malformed parameter throws.
 */
function templateUrl(
  routing: Routing,
  key: string,
  slash: boolean,
  suffix: string,
  params: HrefObject["params"],
  locale: string,
  op: 0 | 1 | 2,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): string {
  const compiled = compilePathnames(routing.pathnames as PathnamesMap, false)!;
  const url = pageUrl(compiled, routing, templateRef(compiled, key, params || {}), locale, {
    op,
    values,
    slash,
    dest: destOf && destOf(locale, op),
  });
  return url && url + suffixFor(suffix, op, undefined, locale);
}

/**
 * THE normalization of an object href, for `<Link>`, the router,
 * `getPathname` and `getAlternates` alike: the pathname without its own `?`/`#` part; the
 * suffix from that part, then `query` (or `search`) joined with `&`, then `hash` (else the
 * pathname's own); one trailing slash kept as written.
 */
export function objectParts(href: {
  pathname?: string | null;
  query?: HrefObject["query"];
  search?: string | null;
  hash?: string | null;
}): { pathname: string; suffix: string } {
  const extra =
    href.query != null
      ? formatQuery(href.query)
      : typeof href.search === "string"
        ? href.search.replace(/^\?/, "")
        : "";
  // Only the end of the WHOLE href is trimmed (as a URL parser trims its input): before an
  // appended query or hash the pathname's own last characters are inside the URL. The marker
  // stands for what follows, so the core's split reads them so (a space run before it is
  // percent-encoded in the path, kept in a query).
  const follows = !!extra || !!href.hash;
  const split = splitPathAndSuffix((href.pathname || "") + (follows ? "#x" : ""));
  const pathname = split.pathname;
  const own = follows ? split.suffix.slice(0, -2) : split.suffix;
  const at = own.indexOf("#");
  const ownSearch = (at < 0 ? own : own.slice(0, at)).replace(/^\?/, "");
  const ownHash = at < 0 ? "" : own.slice(at);
  const search = [ownSearch, extra].filter(Boolean).join("&");
  const hash = href.hash ? (href.hash[0] === "#" ? href.hash : "#" + href.hash) : ownHash;
  return { pathname, suffix: (search ? "?" + search : "") + hash };
}

/**
 * The template key of an object href: its `pathname`, the suffix and
 * one trailing slash off, when that is a KEY of `pathnames` with a bracket. Anything else is
 * a concrete path, brackets included (the switcher's `{ pathname: usePathname() }` on
 * `/files/[x]`), and an app without `pathnames` has no templates; a development build warns
 * once for a bracketed pathname that is not a key.
 */
export function templateKey(
  routing: Routing | null | undefined,
  href: { pathname?: string | null },
): string | undefined {
  if (typeof href.pathname !== "string" || !href.pathname.includes("[")) return;
  const { pathname } = splitPathAndSuffix(href.pathname);
  const key = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const map = routing && routing.pathnames;
  if (map && key.includes("[") && Object.prototype.hasOwnProperty.call(map, key)) return key;
  if (__DEV__ && !warned.has(`[${pathname}`)) {
    warned.add(`[${pathname}`);
    console.warn(
      `[@comvi/next] \`pathname\` "${pathname}" is not a key of \`pathnames\`: treated as a literal path.`,
    );
  }
}

/** An object href's `query`, encoded as Next encodes it (no leading `?`). */
function formatQuery(query: HrefObject["query"]): string {
  if (typeof query === "string") return query.replace(/^\?/, "");
  return Object.entries(query || {})
    .flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value])
        .filter((v) => v !== undefined && v !== null)
        .map((v) => encodeURIComponent(name) + "=" + encodeURIComponent(String(v))),
    )
    .join("&");
}

/** An object href with an origin (`protocol`, `host` or `hostname`): external. */
export const isExternalObject = (href: unknown): boolean =>
  !!href &&
  typeof href === "object" &&
  !!((href as UrlObject).protocol || (href as UrlObject).host || (href as UrlObject).hostname);

/**
 * An external object href as Next's own `formatUrl` (`next/dist/shared/lib/router/utils/
 * format-url`) writes it, so `createRedirect`, `getPathname` and the router send exactly what
 * `<Link>` would: the authority is `host`, else `hostname` (bracketed when it has a `:`) and
 * `port`; with an authority the pathname gets its leading slash.
 */
function externalUrl(o: UrlObject): string {
  const auth = o.auth ? encodeURIComponent(o.auth).replace(/%3A/i, ":") + "@" : "";
  let host: string | false = o.host
    ? auth + o.host
    : o.hostname
      ? auth +
        (o.hostname.includes(":") ? `[${o.hostname}]` : o.hostname) +
        (o.port ? ":" + o.port : "")
      : false;
  let protocol = o.protocol || "";
  let pathname = o.pathname || "";
  let hash = o.hash || "";
  let query: unknown = o.query || "";
  if (query && typeof query === "object") {
    const params = new URLSearchParams();
    const text = (v: unknown) =>
      typeof v === "string"
        ? v
        : (typeof v === "number" && !isNaN(v)) || typeof v === "boolean"
          ? String(v)
          : "";
    for (const [k, v] of Object.entries(query))
      if (Array.isArray(v)) for (const x of v) params.append(k, text(x));
      else params.set(k, text(v));
    query = String(params);
  }
  let search: string = o.search || (query ? `?${String(query)}` : "");
  if (protocol && !protocol.endsWith(":")) protocol += ":";
  if (o.slashes || ((!protocol || /https?|ftp|gopher|file/.test(protocol)) && host !== false)) {
    host = "//" + (host || "");
    if (pathname && pathname[0] !== "/") pathname = "/" + pathname;
  } else if (!host) host = "";
  if (hash && hash[0] !== "#") hash = "#" + hash;
  if (search && search[0] !== "?") search = "?" + search;
  pathname = pathname.replace(/[?#]/g, encodeURIComponent);
  search = search.replace("#", "%23");
  return `${protocol}${host}${pathname}${search}${hash}`;
}

/**
 * `""` (a string, or an object href whose `pathname` is `""`) is "no URL":
 * what the path functions return where a page has none. It stays `""` through every API,
 * so it never becomes the home page; the root is written `"/"`.
 */
export const isNoUrl = (href: unknown): boolean =>
  href === "" ||
  (typeof href === "object" &&
    href !== null &&
    !isExternalObject(href) &&
    (href as { pathname?: unknown }).pathname === "");

/**
 * Any href a navigation function takes (a string or an object) as the URL string in
 * `locale`: a template through {@link templateUrl}, anything else through the string path.
 * `""` is "no URL" ({@link isNoUrl}).
 */
export function urlOf(
  routing: Routing | null | undefined,
  href: Href,
  locale: string,
  op: 0 | 1 | 2 = 0,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): string {
  if (isNoUrl(href)) return "";
  if (typeof href !== "string") {
    // An object with an origin is external, for every producer as for `<Link>`:
    // its URL as Next writes it, never localized; a protocol other than http(s)
    // (`javascript:`, `data:`) is no URL.
    if (isExternalObject(href)) {
      const protocol = (href as UrlObject).protocol;
      return !protocol || /^https?:?$/i.test(protocol) ? externalUrl(href as UrlObject) : "";
    }
    const { pathname, suffix } = objectParts(href);
    const key = templateKey(routing, href);
    if (key === undefined) return urlOf(routing, pathname + suffix, locale, op, undefined, destOf);
    return templateUrl(
      routing!,
      key,
      key !== pathname,
      suffix,
      href.params,
      locale,
      op,
      values,
      destOf,
    );
  }
  return routing ? hrefOf(routing, href, locale, op, values, destOf) : localizeHref(href, locale);
}

/**
 * The app path an href names, as {@link hrefOf} reads it (locale prefix stripped, then the
 * core's `cleanPath`: dot segments resolved, THEN a leading run of `/` `\` one `/`), with the
 * compiled map; `undefined` for an
 * external, `?`/`#`-only or relative href.
 */
function appPath(routing: Routing, href: string) {
  if (isExternalHref(href) || isRelativeFragmentOrQuery(href)) return;
  if (href !== "" && href[0] !== "/" && href[0] !== "\\") return;
  const { pathname, suffix } = splitPathAndSuffix(href);
  // The core's ONE normalization (dot segments, then the leading-slash collapse), after the
  // written prefix is stripped: `/de/..//x` is `/x`, and `..` cannot leave the prefix put back.
  const path = cleanPath(
    stripLocalePrefix(normalizePath(pathname), routing.locales, routing.localePrefixes),
  );
  return {
    path,
    suffix,
    compiled: compilePathnames(routing.pathnames as PathnamesMap, false),
    prefix: extractLocaleFromPath(normalizePath(pathname), routing.locales, routing.localePrefixes),
  };
}

/**
 * The alternates of the page a string href names (a key, or a parameter-less slug of one
 * page), with translated `values`; `undefined` when the map does not have the page.
 */
export function pageAlternates(
  routing: Routing,
  href: string,
  locale: string,
  langs: boolean,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): Alternates | undefined {
  const page = pageOf(routing, href);
  return page && alternatesWith(routing, page.compiled, page.ref, locale, langs, values, destOf);
}

type Alternates = { canonical?: string; languages?: Record<string, string> };
/** A page identity (the core's), named here so a declaration names no private package. */
type Identity = {
  readonly key: string;
  readonly captures: Readonly<Record<string, string | readonly string[]>>;
};

/**
 * The alternates of a page identity: each locale's SEO URL (`pageUrl`, op 2) once,
 * a locale left out where the page has none or where its translated values are unusable.
 */
export function alternatesWith(
  routing: Routing,
  compiled: object,
  ref: Identity,
  locale: string,
  langs: boolean,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
): Alternates {
  const c = compiled as CompiledPathnames;
  const bad = unusableLocales(c, ref, ref.key, values, false);
  // Each locale's SEO URL on its home, absolute; one hreflang per URL
  return valueOwners(
    oneLocalePerUrl(
      collectAlternates(routing.locales, routing.defaultLocale, locale, langs, (l) =>
        bad.has(l)
          ? undefined
          : pageUrl(c, routing, ref, l, { op: 2, values, dest: destOf && destOf(l, 2) }) ||
            undefined,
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

const own = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);

/**
 * The locales whose translated values are unusable for the page `ref` (`undefined`: a
 * path the map does not know, which has no parameters): a missing, empty, `.`/`..`, wrongly
 * shaped value or a name the page's key does not have (`param_missing`, `param_value`,
 * `param_kind`, `param_unknown`). Unless `quiet`, a development build throws the first one
 * (the author sees it where the data is given); in production such a locale has no URL.
 */
export function unusableLocales(
  compiled: object | undefined,
  ref: Identity | undefined,
  path: string,
  values: LocaleParamsValue<string> | undefined,
  quiet: boolean,
): Set<string> {
  const bad = new Set<string>();
  for (const l in values || {}) {
    const given = own(values!, l) && values![l];
    if (!given) continue;
    try {
      if (compiled && ref) localizedRef(compiled as CompiledPathnames, ref, values, l);
      else {
        const name = Object.keys(given).find((n) => given[n] !== undefined);
        if (name !== undefined)
          throw routingError(
            "@comvi/next",
            "param_unknown",
            '`pathname` "' + path + '"',
            __DEV__ ? ' ("' + name + '"; its parameters: none)' : "",
          );
      }
    } catch (error) {
      if (__DEV__ && !quiet) throw error;
      bad.add(l);
    }
  }
  return bad;
}

/**
 * The page the browser's `pathname` is in `locale`, as `useSwitchLocalePath` and
 * `<LocaleParams>` read it.
 */
export function currentPage(
  routing: Routing,
  pathname: string,
  locale: string,
  unprefixed?: readonly string[],
): { rest: string; compiled: object | undefined; ref: Identity | undefined } {
  const rest = pathWithoutLocale(routing, pathname, locale);
  const compiled = compilePathnames(routing.pathnames as PathnamesMap, false);
  const found =
    compiled &&
    resolvePath(
      compiled,
      rest,
      locale,
      unprefixed || unprefixedLocales(routing.localePrefix, routing.locales),
    );
  return { rest, compiled, ref: found ? { key: found.key, captures: found.captures } : undefined };
}

/** The page an href names (a key, or a parameter-less slug of one page), if the map has it. */
function pageOf(
  routing: Routing,
  href: string,
): { compiled: CompiledPathnames; ref: PageRef } | undefined {
  const written = appPath(routing, href);
  const ref = written && written.compiled && resolveHref(written.compiled, written.path);
  return ref ? { compiled: written.compiled!, ref } : undefined;
}

/**
 * Development only: an href that is another locale's PATTERN path is not read as its page
 * (only a parameter-less slug of one page is); it goes as written and is likely a 404.
 */
function warnForeignPattern(compiled: CompiledPathnames, routing: Routing, path: string) {
  for (const l of routing.locales) {
    const found = resolvePath(compiled, path, l);
    if (found && found.t === 0 && found.via === 1 && !warned.has(path)) {
      warned.add(path);
      console.warn(
        `[@comvi/next] "${path}" is the "${l}" path of the page "${found.key}"; a link reads the page's canonical path ("${canonicalOf(compiled, found)}") and uses any other path as written.`,
      );
      return;
    }
  }
}

export const localizeHref = (
  href: string,
  locale: string,
  routing?: Routing,
  op?: 0 | 1,
  destOf?: DestOf,
): string => {
  if (isExternalHref(href)) return href;
  if (isRelativeFragmentOrQuery(href)) return href;
  if (isNoUrl(href)) return ""; // S5
  // Without routing: every locale prefixed, through the core's one normalization.
  if (!routing)
    return formatUrl(undefined, { defaultLocale: "", localePrefix: "always" }, href, locale);
  return hrefOf(routing, href, locale, op, undefined, destOf);
};

export const localizeUrlObject = (
  href: UrlObject,
  locale: string,
  routing?: Routing,
  op?: 0 | 1,
  destOf?: DestOf,
): UrlObject | string => {
  // An object with an origin is external: the URL `urlOf` gives it (`""` for a protocol other
  // than http(s), the inert link), so `<Link>` renders the one decision every producer makes.
  if (isExternalObject(href)) return urlOf(routing, href as HrefObject, locale, op || 0);
  // One without a pathname keeps the current page (Next resolves a query-only object against it).
  if (typeof href.pathname !== "string") return href;
  // Every other object goes through the one normalization and the one helper, as a string:
  // `<Link>` gives Next exactly what `getPathname` and the router give.
  // A `//host/path` pathname is a protocol-relative URL, not a path to prefix.
  if (isExternalHref(href.pathname)) return href;
  // The one normalization and the one helper, so `<Link>` gives Next the
  // URL `getPathname` and the router give. Next formats the object: the localized pathname,
  // and the query and hash as given, or (a pathname with its own `?`/`#`, or `search`) the
  // normalized suffix as `search` and `hash`.
  const url = urlOf(routing, href as HrefObject, locale, op || 0, undefined, destOf);
  // Another domain's URL is absolute, a string (a full navigation)
  if (isExternalHref(url)) return url;
  const { params: _params, ...rest } = href as HrefObject;
  const { pathname, suffix } = splitPathAndSuffix(url);
  if (!/[?#]/.test(href.pathname) && href.search == null) return { ...rest, pathname };
  const at = suffix.indexOf("#");
  const { query: _query, ...plain } = rest;
  return {
    ...plain,
    pathname,
    search: at < 0 ? suffix : suffix.slice(0, at),
    hash: at < 0 ? "" : suffix.slice(at),
  };
};

/**
 * Development only: an href that has no URL in a locale (`""` from the helper) because its
 * URL there is another page's (the core). Once per (href, locale). A locale where the
 * page is `false`, and a switch to a page outside i18n, are the app's own
 * configuration: no warning.
 */
export function warnNoUrl(routing: Routing | null, href: string, locale: string): void {
  if (!__DEV__ || warned.has(`${locale}\n${href}`)) return;
  const page = routing && pageOf(routing, href);
  if (
    page &&
    (!enabledIn(page.compiled, page.ref.key, locale) || outsideI18n(page.compiled, page.ref.key))
  )
    return;
  warned.add(`${locale}\n${href}`);
  // The page is named by its key in the map, never by the href (it may carry a query).
  const named = page ? `An href to \`pathnames["${page.ref.key}"]\`` : "The href";
  console.warn(
    `[@comvi/next] ${named} has no URL in "${locale}": its URL there is another page's. The link is inert and a navigation does nothing.`,
  );
}

/**
 * Development only: a navigation to an object href whose protocol is not http(s)
 * (`javascript:`, `data:`) has no URL. Once; the value is never printed.
 */
export function warnNoUrlProtocol(): void {
  if (!__DEV__ || warned.has("\0protocol")) return;
  warned.add("\0protocol");
  console.warn(
    "[@comvi/next] An href object whose protocol is not http or https has no URL: the navigation does nothing.",
  );
}

/**
 * The URL of the page on `pathname` (the browser's, with its prefix) in `target`, for a
 * locale switch (`useSwitchLocalePath`, the routing rules): the page the URL is in the
 * current locale, with the translated `values` merged by name; another locale is a named
 * switch (prefixed), the current one its public URL; `""` where the page has none, or for a
 * locale outside `locales`.
 */
export function switchLocalePath(
  routing: Routing | null,
  pathname: string,
  current: string,
  target: string,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
  unprefixed?: readonly string[],
): string {
  // A locale outside `locales` has no URL (an inert link), as in Nuxt.
  if (routing && !routing.locales.includes(target)) return "";
  const op = target === current ? 0 : 1;
  const dest = destOf && destOf(target, op);
  if (!routing) {
    const rest =
      pathname === `/${current}`
        ? "/"
        : pathname.startsWith(`/${current}/`)
          ? pathname.slice(current.length + 1)
          : pathname;
    return localizeHref(rest, target);
  }
  const page = currentPage(routing, pathname, current, unprefixed);
  const { rest, ref } = page;
  const compiled = page.compiled as CompiledPathnames | undefined;
  // Unusable translated values: no URL in that locale, never a throw here
  // (`<LocaleParams>` reports them in development where they are given).
  if (unusableLocales(compiled, ref, rest, values, true).has(target)) return "";
  return ref
    ? pageUrl(compiled!, routing, ref, target, {
        op,
        values,
        slash: rest.length > 1 && rest.endsWith("/"),
        dest,
      })
    : formatUrl(compiled, routing, rest, target, { op, dest });
}
