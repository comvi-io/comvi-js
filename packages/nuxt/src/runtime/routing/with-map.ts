/**
 * `#build/comvi.pathnames` for an app WITH `comvi.pathnames`: the core's matcher over the
 * effective map (`#build/comvi.pathnames-data`, written once the pages are known) and the
 * route name table, compiled once per side (the core caches per map object).
 */
import { abortNavigation, createError } from "#app";
import { pathnames, unprefixed, names } from "#build/comvi.pathnames-data";
import {
  alternatesOf,
  collectAlternates,
  compilePathnames,
  encodeSegment,
  finishUrl,
  formatUrl,
  outsideI18n,
  pageUrl,
  pathIn,
  resolveHref,
  splitPathAndSuffix,
  pathOf,
  resolvePath,
  routingWork,
  slugLocale,
  splitLocalePrefix,
  type Captures,
  type Alternates,
  type CompiledPathnames,
  type LocaleParams,
  type PageRef,
  type Resolved,
} from "../_vendor/locale-routing";
import { switchPath } from "../utils/locale-path";
import type { RouteLike, RoutingConfig } from "./names";

const compiled = (): CompiledPathnames => compilePathnames(pathnames, true)!;

// Development only: the core's work counters where a test of the real app reads them (fix
// round E4: one compile per side). Folded away with the counters in a production build.
if (import.meta.dev)
  (globalThis as { __comviRoutingWork?: unknown }).__comviRoutingWork = routingWork;
const trailing = (path: string) => (path.length > 1 && path.endsWith("/") ? "/" : "");

/** source name → locale → route name: the inverse of the table, built once per table. */
const forward = new WeakMap<object, Map<string, Map<string, string>>>();
const byLocale = (): Map<string, Map<string, string>> => {
  let map = forward.get(names);
  if (!map) {
    forward.set(names, (map = new Map()));
    for (const [route, [source, , locale]] of names) {
      let routes = map.get(source);
      if (!routes) map.set(source, (routes = new Map()));
      routes.set(locale, route);
    }
  }
  return map;
};

/** The page a request names (the core's `resolvePath`): `t` 1 switched off, 2 outside i18n (5.3). */
export const pageOf = (rest: string, decode: string, render: string): Resolved =>
  resolvePath(compiled(), rest, decode, unprefixed, render);

/**
 * Under `never`: the one locale whose record a locale-free path is (the core's `slugLocale`), a
 * detection candidate just before Accept-Language (routing contract 2.4, 5.10).
 */
export const slugOf = (rest: string): string | undefined => slugLocale(compiled(), rest);

/** The page has a URL in `locale` (the ONE reselection's test, 5.3). */
export const hasUrl = (page: PageRef, locale: string): boolean =>
  pathIn(compiled(), page, locale) !== undefined;

export const publicPath = (page: PageRef | undefined, rest: string, render: string): string =>
  page ? pathOf(compiled(), page, render)! + trailing(rest) : rest;

/** A segment that does not decode (`%ZZ`, `%FF`): such a path is off the map. */
const malformed = (path: string) =>
  path.split("/").some((s) => {
    try {
      decodeURIComponent(s);
      return false;
    } catch {
      return true;
    }
  });

/**
 * One URL: a segment outside ASCII (Nuxt 3.7 hands the router and the middleware a DECODED
 * path: probe #4) compared in the encoded form; every other segment as written, so `%6E`, a
 * lower-case escape or a backslash is another spelling the middleware redirects.
 */
function sameUrl(a: string, b: string): boolean {
  const norm = (p: string) =>
    p
      .split("/")
      .map((s) => (/[^ -~]/.test(s) ? encodeSegment(s) : s))
      .join("/");
  return norm(a) === norm(b);
}

/** Wire captures in one form: each segment decoded and encoded again (escape case, `%6E`). */
const normalized = (captures: Captures) =>
  JSON.stringify(
    Object.keys(captures)
      .sort()
      .map((k) => {
        const v = captures[k]!;
        return [k, typeof v === "string" ? encodeSegment(v) : v.map(encodeSegment)];
      }),
  );

/** The page identity of a route: its key from the name table and its params, encoded once. */
function identityOf(route: RouteLike): PageRef | undefined {
  const entry =
    route.name === undefined || route.name === null ? undefined : names.get(String(route.name));
  if (!entry || !entry[1]) return;
  const captures: Record<string, string | string[]> = {};
  for (const [name, value] of Object.entries(route.params)) {
    if (Array.isArray(value)) {
      // Nuxt's `(.*)*` gives a trailing slash an empty last element; the core reads none.
      const segments = value[value.length - 1] === "" ? value.slice(0, -1) : value;
      if (segments.length) captures[name] = segments.map(encodeURIComponent);
    } else if (value) captures[name] = encodeURIComponent(value);
  }
  return { key: entry[1], captures };
}

/**
 * vue-router matched the page the core resolved (design note C.4, fix round A1). A route
 * matched through an alias (the app's own URL for its page, which the core does not know)
 * and a path that does not decode (off the map: passed through) are not judged.
 */
export function sameIdentity(
  route: RouteLike,
  page: PageRef | undefined,
  pathname: string,
): boolean {
  const record = route.matched && route.matched[route.matched.length - 1];
  if ((record && record.aliasOf) || malformed(pathname)) return true;
  const entry =
    route.name === undefined || route.name === null ? undefined : names.get(String(route.name));
  // No route at all: the framework's 404, never another page.
  if (!record && !entry) return true;
  if (!page) return !entry || !entry[1];
  const ref = identityOf(route);
  return !!ref && ref.key === page.key && normalized(ref.captures) === normalized(page.captures);
}

/**
 * One page whatever the spelling (fix round A1): a URL that names the page in another
 * spelling (`%6E`, an escape's case), or one vue-router answers with another page, goes to the
 * page's URL; another page at that very URL is a defect of the generated table: development
 * says so, production answers 404, never the wrong page.
 */
export function settle(
  route: RouteLike,
  page: PageRef | undefined,
  pathname: string,
  localized: string,
  exact: boolean,
) {
  if (sameUrl(localized, pathname) && sameIdentity(route, page, pathname)) return undefined;
  // `exact`: `pathname` is the spelling the browser sent (a client navigation, or the server's
  // request line), so a redirect to another spelling lands on it. Otherwise (a server that
  // hands a decoded path) another page at a spelling of the map's URL is a table defect,
  // never a redirect to the same URL, which the server would decode again (fix round 2).
  if (exact ? localized !== pathname : !sameUrl(localized, pathname)) return true;
  if (import.meta.dev)
    throw new Error(
      `[@comvi/nuxt] ${pathname} matched the route "${String(route.name)}", but comvi.pathnames resolves it to ${page ? `"${page.key}"` : "no page"}. Please report this with your comvi.pathnames.`,
    );
  return abortNavigation(createError({ statusCode: 404, statusMessage: "Page not found" }));
}

export function routeNameIn(name: string, locale: string): string {
  const entry = names.get(name);
  const source = entry ? entry[0] : name;
  return byLocale().get(source)?.get(locale) ?? source;
}

/** A named switch's URL (the prefix named in every mode), `""` kept. */
const switched = (url: string, locale: string, config: RoutingConfig, sw: boolean) =>
  url && sw ? switchPath(url, locale, config.defaultLocale, config.localePrefix) : url;

/**
 * The URL of a route (the one on screen, or one the router resolved) in a locale: a page of
 * the map by its identity through the core's `pageUrl` (`""` where it has none: switched off
 * there, or its URL there is another page's, 5.3); any other route by its path without the
 * prefix. `sw`: a named switch to that locale (a page outside i18n has none: `""`). `values`:
 * the page's translated parameter values (5.2).
 */
export function routeUrl(
  route: RouteLike,
  pathname: string,
  locale: string,
  config: RoutingConfig,
  sw = false,
  values?: LocaleParams,
): string {
  const rest = splitLocalePrefix(pathname, config.locales).rest;
  const ref = identityOf(route);
  if (!ref) return switched(finishUrl(config, rest, locale), locale, config, sw);
  if (sw && outsideI18n(compiled(), ref.key)) return "";
  const url = pageUrl(compiled(), config, ref, locale, { values, slash: !!trailing(rest) });
  return switched(url, locale, config, sw);
}

/** The alternates of the route on screen (the core's `alternatesOf` for a page of the map). */
export function alternates(
  route: RouteLike,
  pathname: string,
  locale: string,
  config: RoutingConfig,
  langs: boolean,
  values?: LocaleParams,
): Alternates {
  const ref = identityOf(route);
  if (ref) return alternatesOf(compiled(), config, ref, locale, langs, values);
  const rest = splitLocalePrefix(pathname, config.locales).rest;
  return collectAlternates(config.locales, config.defaultLocale, locale, langs, (l) =>
    finishUrl(config, rest, l, { op: 2 }),
  );
}

/** An href the app wrote, in a locale (`sw`: a named switch; a page outside i18n has none). */
export function localizeHref(
  href: string,
  locale: string,
  config: RoutingConfig,
  sw = false,
): string {
  if (sw) {
    const ref = resolveHref(compiled(), splitPathAndSuffix(href).pathname);
    if (ref && outsideI18n(compiled(), ref.key)) return "";
  }
  return switched(formatUrl(compiled(), config, href, locale), locale, config, sw);
}
