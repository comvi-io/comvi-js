import type { UrlObject } from "url";
import {
  cleanPath,
  finishUrl,
  localeOf,
  routingDest,
  type PluginRouting,
  splitLocalePrefix,
  stripLocalePrefix as stripLocalePrefixShared,
} from "@comvi/locale-routing";
import {
  foreignPage,
  hrefPage,
  matchHref,
  tableOf,
  templateHref,
  toCanonical,
} from "@comvi/next/routing-core";
import type { Href, HrefObject, Routing } from "./types";
import type { Dest, DestOf } from "./context";
import { basePath, helperProtocol } from "./headers";

declare const __DEV__: boolean;

/**
 * The href contract of `<Link>`, the router and `getPathname` (next-intl's):
 *
 * - a key of `pathnames` (`"/parcels"`), with an optional query and hash: the page's URL in
 *   the locale. A concrete path a key's pattern matches (`"/blog/hello"`) is that page too;
 * - an object `{ pathname: key, params?, query?, hash? }`: a bracketed key is a template filled
 *   with `params`. Next formats the object (`<Link>` hands it to Next's link);
 * - an explicit external URL (a string with the scheme `http:`, `https:`, `mailto:` or `tel:`, or
 *   an object with such a `protocol` and a `host` or `hostname`), a `?`/`#`-only or relative
 *   href: passed through to Next as written. Every other href is origin-less: its URL, resolved
 *   as a browser does, must stay on this site (`allowed`); one that leaves it (`//host`,
 *   `\\host`, `https:\\host` in `pathname`), a blocked or unknown scheme, and an object whose
 *   `pathname` is not a string have no URL: the inert link, no navigation;
 * - a localized URL (a path whose first segment is a locale's prefix, `"/uk/posylky"`) is
 *   passed through as written (a development warning), unless it is not clean (a dot segment,
 *   a backslash, a control byte); any other path is cleaned and prefixed as written.
 *
 * Parameter checks run in development (their codes); production writes a best-effort URL.
 */

/** A URL with a scheme, or protocol-relative. */
export const isExternalHref = (href: string): boolean =>
  /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");

/** The schemes an explicit external URL may have; any other has no URL. */
const ALLOWED = /^(https?|mailto|tel):$/;

/**
 * An absolute URL as a URL parser reads it (it drops leading C0 controls and spaces, and tabs
 * and newlines anywhere): `true` with an allowed scheme, `false` with any other, `undefined`
 * without a scheme (origin-less).
 */
function absolute(url: string): boolean | undefined {
  try {
    return ALLOWED.test(new URL(url).protocol);
  } catch {
    return;
  }
}

/**
 * An origin-less URL that stays on this site: resolved as a browser resolves it (`\` is `/`,
 * `//host` is another host, `https:host` is another origin on an http page), against an
 * `http:` and an `https:` page, the same origin both times.
 */
function onSite(url: string): boolean {
  for (const origin of ["https://app.invalid", "http://app.invalid"])
    try {
      if (new URL(url, origin + basePath() + "/").origin !== origin) return false;
    } catch {
      return false;
    }
  return true;
}

/**
 * THE rule for every URL a producer writes (`<Link>`, the router, `getPathname`, `redirect`,
 * the switch): an absolute URL with an allowed scheme (`http:`, `https:`, `mailto:`, `tel:`),
 * or an origin-less URL that stays on this site. Anything else has no URL (`""`).
 */
export const allowed = (url: string): boolean => absolute(url) ?? onSite(url);

/**
 * The path of an origin-less href (one that stays on this site): an href that starts with `/`;
 * `undefined`: a relative href (or one a parser reads past leading spaces), as written.
 */
const pathIn = (href: string): string | undefined => (href[0] === "/" ? href : undefined);

/** An object href without an origin whose URL (as Next formats it, or its `href`) leaves the site. */
const isOffSiteObject = (href: UrlObject): boolean =>
  !onSite(formatUrlObject(href)) || (typeof href.href === "string" && !allowed(href.href));

/**
 * An href that has no URL by the rule above, whatever the routing: an absolute URL with another
 * scheme, an origin-less one that leaves the site, a value that is neither a string nor an
 * object, an object without an origin whose `pathname` is not a string, or an object with an
 * origin that is not explicit (`protocol` with
 * `host` or `hostname`, an allowed scheme).
 */
function offSite(href: unknown): boolean {
  if (typeof href === "string") return !allowed(href);
  if (!href || typeof href !== "object" || Array.isArray(href)) return true;
  const o = href as UrlObject;
  if (isExternalObject(o))
    return !(o.protocol && (o.host || o.hostname) && absolute(formatUrlObject(o)));
  if (o.pathname != null && typeof o.pathname !== "string") return true;
  return isOffSiteObject({ ...o, slashes: undefined });
}

/**
 * A URL a producer made absolute for another domain, from an href that was a path: the
 * navigation is a full one (a plain `<a>`, `location.assign`), never prefetched, and writes no
 * cookie (the destination's middleware does).
 */
export const crossDomain = (url: string, href: unknown): boolean =>
  isExternalHref(url) &&
  !(typeof href === "string" ? isExternalHref(href) : isExternalObject(href));

/** An object href with an origin (`protocol`, `host` or `hostname`): external. */
export const isExternalObject = (href: unknown): boolean =>
  !!href &&
  typeof href === "object" &&
  !!((href as UrlObject).protocol || (href as UrlObject).host || (href as UrlObject).hostname);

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
 * Re-exported for this package's own routing seam (middleware, the provider's canonical replace) and its
 * tests. Written as an ANNOTATED alias rather than `export { stripLocalePrefix }`
 * because a re-exported imported binding makes tsc name its origin in the
 * emitted `utils.d.ts` — and the shared locale-routing package is
 * private to this repository, so a published declaration may not name it.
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

/**
 * The canonical path (the key, filled) of a locale-free path read in `preferredLocale`; with
 * `unprefixed`, the shared unprefixed table's other locales too (as the switcher reads it).
 */
export const getCanonicalPathname = (
  pathname: string,
  routing: Routing,
  preferredLocale?: string,
  unprefixed?: readonly string[],
): string =>
  toCanonical(
    tableOf(routing),
    pathname.startsWith("/") ? pathname : "/" + pathname,
    preferredLocale ?? "",
    unprefixed,
  );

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
  warnOnce(
    "domain\n" + domain,
    "The `domain` given is not a configured domain: the URL is the locale's home, absolute.",
    !!domain,
  );
  return (locale) => destOf(locale, 2);
}

/** Development only: the warnings already given (once each). */
const warned = new Set<string>();
function warnOnce(id: string, text: string, when = true): void {
  if (__DEV__ && when && !warned.has(id)) {
    warned.add(id);
    console.warn("[@comvi/next] " + text);
  }
}

/**
 * The URL of a path the app wrote (no query or hash) in `locale`; `undefined`: pass the href
 * through as written. `template`: an object's bracketed key, filled with `params`.
 */
function pathUrl(
  routing: Routing | null | undefined,
  path: string,
  locale: string,
  op: 0 | 1 | 2,
  dest: Dest | undefined,
  template?: { params?: HrefObject["params"] },
): string | undefined {
  // Without routing: every locale prefixed
  if (!routing) return finishUrl({ defaultLocale: "", localePrefix: "always" }, path, locale);
  // A template href of a pattern key (the map's; none without one)
  const filled = template && templateHref(routing, path, locale, op, dest, template.params || {});
  if (filled !== undefined) return filled;
  // A localized URL goes as written, but only a clean one: a dot segment, a backslash or a
  // control byte would let the browser read it off the prefix (`/de/..//evil.com` is
  // `//evil.com`), so such a path is cleaned and prefixed as any other (the engine's `cleanPath`).
  // The switch URL of `useSwitchLocalePath` handed to `<Link locale>` is one: no warning where
  // the prefix names the link's own locale.
  const written = localeOf(path.split("/")[1]!, routing.locales, routing.localePrefixes);
  if (written && cleanPath(path) === path) {
    warnOnce(
      "l" + path,
      `"${path}" starts with the prefix of "${written}": a link takes a key of \`pathnames\` (or a path without the prefix) and passes a localized URL through as written.`,
      written !== locale,
    );
    return;
  }
  // A key or a pattern's concrete path (the map's). A path that is not clean is never read as a
  // key, nor matched against a pattern (`/archive/../about` is no capture of `/archive/[...rest]`):
  // cleaned and prefixed.
  const hit = matchHref(routing, path, locale, op, dest);
  if (hit !== undefined) return hit;
  if (__DEV__) {
    warnOnce(
      "[" + path,
      `\`pathname\` "${path}" is not a key of \`pathnames\`: treated as a literal path.`,
      !!template && path.includes("["),
    );
    // another locale's path of a page (its slug, or its pattern filled): not that page
    const own = foreignPage(routing, path);
    if (own)
      warnOnce(
        path,
        `"${path}" is the "${own.locale}" path of the page "${own.key}"; a link reads the page's canonical path ("${own.canonical}") and uses any other path as written.`,
      );
  }
  return finishUrl(routing, path, locale, { op, dest });
}

/**
 * THE navigation helper: what `<Link>` hands to Next's link for an href in `locale` (see the
 * contract above): a string, an object (Next formats its query and hash), or the href
 * untouched; `""` where it has no URL (the inert link). A URL on another domain (absolute) is
 * always a string.
 */
export function linkHref(
  routing: Routing | null | undefined,
  href: Href | UrlObject,
  locale: string,
  op: 0 | 1 | 2,
  destOf?: DestOf,
): string | UrlObject {
  const out = localized(routing, href, locale, op, destOf);
  // The effective URL, after every normalisation, is what is checked last (every producer
  // dispatches through here): the same rule as the href's.
  return out && allowed(typeof out === "string" ? out : formatUrlObject(out)) ? out : "";
}

function localized(
  routing: Routing | null | undefined,
  href: Href | UrlObject,
  locale: string,
  op: 0 | 1 | 2,
  destOf?: DestOf,
): string | UrlObject {
  if (isNoUrl(href) || offSite(href)) return "";
  const dest = destOf && destOf(locale, op);
  if (typeof href === "string") {
    const path = pathIn(href);
    if (path === undefined) return href;
    const end = path.search(/[?#]/);
    const url = pathUrl(routing, end < 0 ? path : path.slice(0, end), locale, op, dest);
    return url === undefined ? path : url && url + (end < 0 || op === 2 ? "" : path.slice(end));
  }
  const { params, ...rest } = href as HrefObject;
  if (isExternalObject(href)) return rest;
  // Without an origin, `slashes` would only make the formatted URL protocol-relative (and hide
  // a scheme in `pathname` behind `//`): dropped before anything reads the object.
  delete (rest as UrlObject).slashes;
  const pathname = typeof rest.pathname === "string" ? pathIn(rest.pathname) : undefined;
  if (pathname === undefined) return rest;
  const url = pathUrl(routing, pathname, locale, op, dest, { params });
  if (url === undefined) return rest;
  if (!url) return "";
  const out: UrlObject = { ...rest, pathname: url };
  return isExternalHref(url) ? formatUrlObject(out) : out;
}

/** The URL string of an href: the router's, `getPathname`'s (an object as Next formats it). */
export function urlOf(
  routing: Routing | null | undefined,
  href: Href,
  locale: string,
  op: 0 | 1 | 2 = 0,
  destOf?: DestOf,
): string {
  const out = linkHref(routing, href, locale, op, destOf);
  return typeof out === "string" ? out : formatUrlObject(out);
}

/**
 * A URL object as Next's own `formatUrl` (`next/dist/shared/lib/router/utils/format-url`)
 * writes it, for the producers that need a string (the router, `getPathname`, `redirect`), so
 * they send exactly what `<Link>` would (a test holds the two equal).
 */
export function formatUrlObject(o: UrlObject): string {
  let auth = o.auth ? encodeURIComponent(o.auth) : "";
  const colon = auth.search(/%3A/i); // the first only, as Next does
  if (colon >= 0) auth = auth.slice(0, colon) + ":" + auth.slice(colon + 3);
  if (auth) auth += "@";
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
  const hashAt = search.indexOf("#"); // the first only, as Next does
  if (hashAt >= 0) search = search.slice(0, hashAt) + "%23" + search.slice(hashAt + 1);
  return `${protocol}${host}${pathname}${search}${hash}`;
}

/**
 * Development only: an href that has no URL in a locale: a `javascript:` one, or a page whose
 * URL there is another page's (the core). Once per (href, locale). A locale where the page is
 * `false`, and a page outside i18n, are the app's own configuration: no warning.
 */
export function warnNoUrl(routing: Routing | null, href: Href | UrlObject, locale: string): void {
  if (!__DEV__) return;
  // the value is never printed
  if (offSite(href)) {
    warnOnce(
      "\0protocol",
      "COMVI_OFF_ORIGIN_HREF: an href that leaves this site without an explicit origin (`//host`, `\\\\host`, a scheme in `pathname`), or whose scheme is not http:, https:, mailto: or tel:, has no URL: the link is inert and a navigation does nothing.",
    );
    return;
  }
  const path = typeof href === "string" ? href : String(href.pathname);
  const page = routing && hrefPage(routing, path, typeof href !== "string", locale);
  if (page && page.quiet) return;
  // The page is named by its key in the map, never by the href (it may carry a query).
  warnOnce(
    locale + "\n" + path,
    `${page ? `An href to \`pathnames["${page.key}"]\`` : "The href"} has no URL in "${locale}": its URL there is another page's. The link is inert and a navigation does nothing.`,
  );
}
