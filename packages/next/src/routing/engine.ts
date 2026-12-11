import {
  canonicalOf,
  cleanPath,
  collectAlternates,
  compilePathnames,
  formatUrl,
  localizedRef,
  oneLocalePerUrl,
  pageUrl,
  resolveHref,
  resolvePath,
  routingError,
  slugLocale,
  splitLocalePrefix,
  splitPathAndSuffix,
  valueOwners,
  type CompiledPathnames,
  type PageRef,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { LocaleParamsValue, Routing } from "./types";
import type { DestOf } from "./context";
import { isExternalHref } from "./utils";

declare const __DEV__: boolean;

/**
 * The server's helpers on the shared engine: `getAlternates` and the slug locale. The client's
 * helpers run the routing core (`./core`) on the engine's table, held to the engine by the
 * oracle test. `getAlternates` reads an href as written: a leading locale prefix stripped, dot
 * segments resolved, a path the map knows (a key, or a parameter-less slug of one page) its page.
 */

/** The compiled map of each `pathnames` object, compiled once. */
const compiledMaps = new WeakMap<object, CompiledPathnames | undefined>();
function compiledMap(routing: Routing): CompiledPathnames | undefined {
  const map = routing.pathnames;
  if (!map) return;
  if (!compiledMaps.has(map)) compiledMaps.set(map, compilePathnames(map as PathnamesMap, false));
  return compiledMaps.get(map);
}
/** `compiledMap`, its result opaque, so a declaration names no private package. */
export const compiledOf: (routing: Routing) => object | undefined = compiledMap;

/**
 * The app path an href names (locale prefix stripped, then the engine's `cleanPath`: dot
 * segments resolved, THEN a leading run of `/` `\` one `/`), with the written locale;
 * `undefined` for an external, `?`/`#`-only or relative href.
 */
function appPath(routing: Routing, href: string) {
  if (isExternalHref(href) || href[0] === "#" || href[0] === "?") return;
  if (href !== "" && href[0] !== "/" && href[0] !== "\\") return;
  const { pathname, suffix } = splitPathAndSuffix(href);
  const written = splitLocalePrefix(
    pathname ? (pathname.startsWith("/") ? pathname : "/" + pathname) : "/",
    routing.locales,
    routing.localePrefixes,
  );
  return { path: cleanPath(written.rest), suffix, prefix: written.locale };
}

/** Development only: the paths already warned about (once each). */
const warned = new Set<string>();

/**
 * An href read as written, as the URL of the page in `locale` (SEO, `op` 2: no query, no
 * hash): a path the map knows its page's URL; a path written with a locale's prefix first read
 * in THAT locale; any other path prefixed as written.
 */
export function seoHref(routing: Routing, href: string, locale: string, destOf?: DestOf): string {
  const written = appPath(routing, href);
  if (!written) return href;
  const { path, suffix, prefix } = written;
  const compiled = compiledMap(routing);
  const dest = destOf && destOf(locale, 2);
  if (compiled && !resolveHref(compiled, path)) {
    const found = prefix && resolvePath(compiled, path, prefix);
    if (found && found.t === 0)
      return pageUrl(compiled, routing, found, locale, {
        op: 2,
        slash: path.length > 1 && path.endsWith("/"),
        dest,
      });
    if (__DEV__)
      for (const l of routing.locales) {
        const own = resolvePath(compiled, path, l);
        if (own && own.t === 0 && own.via === 1 && !warned.has(path)) {
          warned.add(path);
          console.warn(
            `[@comvi/next] "${path}" is the "${l}" path of the page "${own.key}"; a link reads the page's canonical path ("${canonicalOf(compiled, own)}") and uses any other path as written.`,
          );
          break;
        }
      }
  }
  return formatUrl(compiled, routing, path + suffix, locale, { op: 2, dest });
}

/**
 * The locales whose translated values are unusable for the page `ref` (`undefined`: a path the
 * map does not know, which has no parameters): a missing, empty, `.`/`..`, wrongly shaped value
 * or a name the page's key does not have. A development build throws the first one (the author
 * sees it where the data is given); in production such a locale has no alternate.
 */
export function unusableLocales(
  compiled: object | undefined,
  ref: Identity | undefined,
  path: string,
  values: LocaleParamsValue<string> | undefined,
): Set<string> {
  const bad = new Set<string>();
  for (const l in values || {}) {
    const given = Object.prototype.hasOwnProperty.call(values, l) && values![l];
    if (!given) continue;
    try {
      if (compiled && ref) localizedRef(compiled as CompiledPathnames, ref as PageRef, values, l);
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
      if (__DEV__) throw error;
      bad.add(l);
    }
  }
  return bad;
}

/**
 * The locale an unprefixed path names under `localePrefix: "never"`: the one
 * locale whose `pathnames` value it is. A path that is a page's key, or a slug
 * two locales share, names none.
 */
export const getSlugLocale = (pathname: string, routing: Routing): string | undefined => {
  const compiled = compiledMap(routing);
  return compiled && slugLocale(compiled, pathname.startsWith("/") ? pathname : "/" + pathname);
};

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
  const written = appPath(routing, href);
  const compiled = written && compiledMap(routing);
  const ref = compiled && resolveHref(compiled, written.path);
  return ref && alternatesWith(routing, compiled, ref, locale, langs, values, destOf);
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
  const bad = unusableLocales(c, ref, ref.key, values);
  // Each locale's SEO URL on its home, absolute; one hreflang per URL
  return valueOwners(
    oneLocalePerUrl(
      collectAlternates(routing.locales, routing.defaultLocale, locale, langs, (l) =>
        bad.has(l)
          ? undefined
          : pageUrl(c, routing, ref as PageRef, l, {
              op: 2,
              values,
              dest: destOf && destOf(l, 2),
            }) || undefined,
      ),
      destOf,
    ),
    c,
    routing,
    ref as PageRef,
    values,
    destOf,
  );
}
