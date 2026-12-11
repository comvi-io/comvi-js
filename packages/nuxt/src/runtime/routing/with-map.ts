/**
 * `#build/comvi.pathnames` for an app WITH `comvi.pathnames`: the core's matcher over the
 * effective map (`#build/comvi.pathnames-data`, written once the pages are known) and the
 * route name table, compiled once per side (the core caches per map object).
 */
import { abortNavigation, createError } from "#app";
import { pathnames, unprefixed, names } from "#build/comvi.pathnames-data";
import {
  alternatesOf,
  compilePathnames,
  encodeCaptures,
  encodeSegment,
  finishUrl,
  formatUrl,
  hasUrl as coreHasUrl,
  localizedRef,
  pageUrl,
  recordsLocale,
  resolveHref,
  splitPathAndSuffix,
  pathOf,
  resolvePath,
  routingWork,
  slugLocale,
  splitLocalePrefix,
  suffixFor,
  type Captures,
  type Alternates,
  type CompiledPathnames,
  type LocaleParams,
  type PageRef,
  type ParamValues,
  type Resolved,
  usableValues,
} from "../_vendor/locale-routing";
import { urlIn } from "../utils/locale-path";
import { pathOnly } from "./no-map";
import type { Current, RouteLike, RoutingConfig } from "./names";
import type { Detected } from "../utils/detect";

const compiled = (): CompiledPathnames => compilePathnames(pathnames, true)!;
export const compiledMap = compiled;

// Development only: the core's work counters where a test of the real app reads them (one
// compile per side). Folded away with the counters in a production build.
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

/** The page a request names (the core's `resolvePath`): `t` 1 switched off, 2 outside i18n. */
export const pageOf = (rest: string, decode: string, render: string): Resolved =>
  resolvePath(compiled(), rest, decode, unprefixed, render);

/**
 * Under `never`: the one locale whose record a locale-free path is (the core's `slugLocale`), a
 * detection candidate just before Accept-Language.
 */
export function slugOf(
  path: string,
  config: Pick<RoutingConfig, "locales" | "localePrefix" | "localePrefixes">,
): string | undefined {
  const { locale, rest } = splitLocalePrefix(path, config.locales, config.localePrefixes);
  return config.localePrefix === "never" && !locale ? slugLocale(compiled(), rest) : undefined;
}

/** What the middleware hands `offPage`: the request and its answers. */
export interface OffPageInput {
  urlLocale: string | undefined;
  rest: string;
  pathname: string;
  suffix: string;
  exact: boolean;
  to: RouteLike;
  detected: Detected;
  config: RoutingConfig;
  notFound: () => unknown;
  redirect: (url: string) => unknown;
  reselect: (ok: (locale: string) => boolean) => Detected;
}

/**
 * before any effect: a page outside i18n (`t: 2`) is bypassed at its own
 * URL, 404 under a prefix, one unprefixed redirect elsewhere; a page switched off in the
 * selected locale (`t: 1`) is 404 from the prefix, else ONE reselection among the locales where
 * it has a URL. `{ answer }` ends the middleware with it; `{ detected, page }` goes on with the
 * reselected locale.
 */
export function offPage(
  r: Exclude<Resolved, undefined>,
  o: OffPageInput,
): { answer: unknown } | { detected: Detected; page: PageRef } {
  if (o.urlLocale) return { answer: o.notFound() };
  if (r.t === 2) {
    const path = publicPath(r, o.rest, o.detected.locale);
    if (path === undefined) return { answer: o.notFound() };
    // Its one URL, never prefixed, with the slash policy.
    const own = finishUrl({ ...o.config, localePrefix: "never" }, path, o.detected.locale);
    const verdict = settle(o.to, r, o.pathname, own, o.exact);
    return {
      answer:
        verdict === undefined ? undefined : verdict === true ? o.redirect(own + o.suffix) : verdict,
    };
  }
  const ok = (l: string) => hasUrl(r, l, o.config);
  const again = o.reselect(ok);
  if (!ok(again.locale)) return { answer: o.notFound() };
  return { detected: again, page: { key: r.key, captures: r.captures } };
}

/**
 * The page has a URL in `locale` (the ONE reselection's test; the core's recipe: its
 * `pageUrl` is not `""`, so a URL whose first segment would read as a locale prefix is none).
 */
export const hasUrl = (page: PageRef, locale: string, config: RoutingConfig): boolean =>
  coreHasUrl(compiled(), config, page, locale, 0, config.destOf && config.destOf(locale, 0));

/**
 * The core's one cookie rule (`recordsLocale`), in the polarity the middleware reads: `true`
 * keeps the stored cookie. A page that has no URL in the stored cookie's locale keeps it when a
 * request or navigation lands on its prefixed URL; a client navigation from another locale of
 * the same page (`from`, with the values `useLocaleParams` set on it) is a switch and writes; a hard document load has no `from` and keeps
 * it (named limit).
 */
export const keepsCookie = (
  rendered: string,
  stored: string | null | undefined,
  page: PageRef | undefined,
  config: RoutingConfig,
  from?: { route: RouteLike; locale: string; values?: LocaleParams },
): boolean => {
  const previous = from && identityOf(from.route);
  // The page the previous page's own switch names for `rendered`: with the translated values it
  // set (those the core can use), else its key and parameters. A locale whose value is unusable
  // has no switch URL (`""`) there, so a landing in it is no switch.
  const usable = previous && usableValues(compiled(), previous, from!.values);
  const values = usable && usable.values;
  return !recordsLocale(
    compiled(),
    config,
    page,
    rendered,
    stored ?? undefined,
    previous && !usable!.bad.has(rendered)
      ? {
          ref: values ? localizedRef(compiled(), previous, values, rendered) : previous,
          locale: from!.locale,
        }
      : undefined,
    config.destOf,
  );
};

/** `undefined`: the page has no URL in `render` (a reselected locale whose switch failed). */
export function publicPath(
  page: PageRef | undefined,
  rest: string,
  render: string,
): string | undefined {
  if (!page) return rest;
  const path = pathOf(compiled(), page, render);
  return path === undefined ? undefined : path + trailing(rest);
}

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

/** One trailing slash is no other URL (never a redirect for a slash alone). */
const bare = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);

/**
 * One URL: a segment outside ASCII (Nuxt 3 hands the router and the middleware a DECODED
 * path) compared in the encoded form; every other segment as written, so `%6E`, a
 * lower-case escape or a backslash is another spelling the middleware redirects. One trailing
 * slash is ignored.
 */
function sameUrl(a: string, b: string): boolean {
  const norm = (p: string) =>
    bare(p)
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

/** The route is a page of the map (its translated values go through the core). */
export const isMapped = (route: RouteLike): boolean => !!identityOf(route);

/** The key of a route name: its own row, else (a page switched off where `N` would be) any row of the source. */
function keyOfName(name: string): string | undefined {
  const entry = names.get(name) ?? names.get(byLocale().get(name)?.values().next().value ?? "");
  return entry && entry[1] ? entry[1] : undefined;
}

/**
 * The page identity of a route: its key from the name table and its params through the core's
 * `encodeCaptures` (decoded values, encoded once per segment; vue-router's `""` and `[]` for an
 * absent optional are no value). Params that are no page's (`.`, `..`): no identity.
 */
function identityOf(route: RouteLike): PageRef | undefined {
  const key =
    route.name === undefined || route.name === null
      ? undefined
      : names.get(String(route.name))?.[1];
  if (!key) return;
  const params: Record<string, string | string[] | undefined> = {};
  for (const [name, value] of Object.entries(route.params)) {
    // Nuxt's `(.*)*` gives a trailing slash an empty last element; the core reads none.
    params[name] =
      Array.isArray(value) && value[value.length - 1] === "" ? value.slice(0, -1) : value;
  }
  try {
    return { key, captures: encodeCaptures(compiled(), key, params) };
  } catch {
    return;
  }
}

/** Development: the core's error for values the page on screen cannot use, where they are given. */
export function checkParams(route: RouteLike, values: LocaleParams, config: RoutingConfig): void {
  const ref = identityOf(route);
  if (ref) for (const l of Object.keys(values)) pageUrl(compiled(), config, ref, l, { values });
}

/** `current.values` when `ref` is the page on screen (the values belong to it alone). */
const valuesFor = (ref: PageRef, current?: Current): LocaleParams | undefined => {
  if (!current || !current.values) return;
  const own = identityOf(current.route);
  return own && own.key === ref.key && normalized(own.captures) === normalized(ref.captures)
    ? current.values
    : undefined;
};

/**
 * A named target `{ name, params }` of a page of the map, in a locale (Nuxt's template
 * form): its params through the core's `encodeCaptures`, so a missing or bad
 * value throws the core's error; `undefined` for a route off the map (the router resolves it).
 */
export function namedUrl(
  name: string,
  params: ParamValues,
  locale: string,
  config: RoutingConfig,
  sw = false,
  current?: Current,
): string | undefined {
  const key = keyOfName(name);
  if (!key) return;
  // Numbers, as vue-router and Nuxt's typed pages accept them, are written as strings.
  const text = (v: unknown) => (typeof v === "number" ? String(v) : v);
  const given: Record<string, unknown> = {};
  for (const n of Object.keys(params)) {
    const v = params[n];
    given[n] = Array.isArray(v) ? v.map(text) : text(v);
  }
  const ref = { key, captures: encodeCaptures(compiled(), key, given as ParamValues) };
  const own = usableValues(compiled(), ref, valuesFor(ref, current));
  if (own.bad.has(locale)) return "";
  const at = urlIn(config, sw, locale);
  return pageUrl(compiled(), at.routing, ref, locale, { values: own.values, ...at.o });
}

/**
 * vue-router matched the page the core resolved. A route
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
 * One page whatever the spelling: a URL that names the page in another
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
  // never a redirect to the same URL, which the server would decode again.
  if (exact ? bare(localized) !== bare(pathname) : !sameUrl(localized, pathname)) return true;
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

/**
 * The URL of a route (the one on screen, or one the router resolved) in a locale: a page of
 * the map by its identity through the core's `pageUrl` (`""` where it has none: switched off
 * there, or its URL there is another page's); any other route by its path without the
 * prefix. `sw`: a named switch to that locale (a page outside i18n has none: `""`). `values`:
 * the page's translated parameter values.
 */
export function routeUrl(
  route: RouteLike,
  pathname: string,
  locale: string,
  config: RoutingConfig,
  sw = false,
  values?: LocaleParams,
): string {
  const rest = splitLocalePrefix(pathname, config.locales, config.localePrefixes).rest;
  const ref = identityOf(route);
  const at = urlIn(config, sw, locale);
  if (!ref) return finishUrl(at.routing, rest, locale, at.o);
  const own = usableValues(compiled(), ref, values);
  if (own.bad.has(locale)) return "";
  return pageUrl(compiled(), at.routing, ref, locale, {
    values: own.values,
    slash: !!trailing(rest),
    ...at.o,
  });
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
  if (ref) {
    const own = usableValues(compiled(), ref, values);
    const out = alternatesOf(compiled(), config, ref, locale, langs, own.values, config.destOf);
    if (own.bad.has(locale)) return {};
    for (const l of own.bad) {
      if (out.languages) delete out.languages[l];
      if (out.languages && l === config.defaultLocale) delete out.languages["x-default"];
    }
    return out;
  }
  const rest = splitLocalePrefix(pathname, config.locales, config.localePrefixes).rest;
  return pathOnly(config, rest, locale, langs);
}

/** An href the app wrote, in a locale (`sw`: a named switch; a page outside i18n has none). */
export function localizeHref(
  href: string,
  locale: string,
  config: RoutingConfig,
  sw = false,
  current?: Current,
  prefix?: string,
): string {
  const split = splitPathAndSuffix(href);
  let ref: PageRef | undefined = resolveHref(compiled(), split.pathname);
  // A path written with a locale's prefix that names no page as written is read in THAT
  // locale, as the middleware reads it (`/de/artikel/hallo` is the blog page in any locale).
  const found =
    !ref && prefix !== undefined ? resolvePath(compiled(), split.pathname, prefix) : undefined;
  if (found && found.t === 0) ref = { key: found.key, captures: found.captures };
  const own = ref
    ? usableValues(compiled(), ref, valuesFor(ref, current))
    : { bad: new Set<string>() };
  if (own.bad.has(locale)) return "";
  const at = urlIn(config, sw, locale);
  if (found && found.t === 0) {
    const path = split.pathname;
    const url = pageUrl(compiled(), at.routing, ref!, locale, {
      values: own.values,
      slash: path.length > 1 && path.endsWith("/"),
      ...at.o,
    });
    return url && url + suffixFor(split.suffix, at.o.op, undefined, locale);
  }
  return formatUrl(compiled(), at.routing, href, locale, { values: own.values, ...at.o });
}
