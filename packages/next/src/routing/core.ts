import {
  cleanPath,
  finishUrl,
  localeOf,
  prefixAt,
  routingError,
  unprefixedLocales,
} from "@comvi/locale-routing";
import type { Dest, DestOf } from "./context";
import type { Routing } from "./types";

declare const __DEV__: boolean;

/**
 * The routing core of `@comvi/next`'s browser helpers: the shared engine's reverse match
 * (`resolvePath`, its fixed point included) and URL writer (`pageUrl`), run on a TABLE the
 * engine computed at build (`browserTable`, written by `withComvi()` into the routing data):
 * the map read, the templates parsed and the pattern lists ranked, so the browser only looks
 * things up. The parameter checks and their codes run in development; production encodes
 * what it is given. The oracle test (`tests/core-oracle.test.ts`) holds this to the engine's
 * answers, category by category. Next's grammar only; a URL is decoded and answered in one
 * locale.
 */

/**
 * A template: the fixed segments (an encoded literal, or `":" + name` for `[name]`), then the
 * tail (1 `[[name]]`, 2 `[...name]`, 3 `[[...name]]`) and its name when there is one.
 */
export type TableTemplate = [fixed: string[], tail?: 0 | 1 | 2 | 3, name?: string];
/**
 * The table the browser reads: the engine's `BrowserTable` (written here, so a declaration
 * names no private package; a test holds the two equal).
 */
export interface Table {
  /** key → [the key's template, locale → the value's template or 0 (`false`), flags: 1 literal key, 2 outside i18n] */
  P: Record<string, [TableTemplate, Record<string, TableTemplate | 0>, number]>;
  /** encoded literal key → key */
  K?: Record<string, string>;
  /** locale → encoded literal value → key */
  V?: Record<string, Record<string, string>>;
  /** encoded literal value → its key, only where exactly one page has it */
  O?: Record<string, string>;
  /** namespace (`""` the keys, else a locale) → the pattern keys ranked; a locale whose list is the keys' is left out */
  X?: Record<string, string[]>;
  /** the fixed point's hop bound */
  B: number;
}
/** Wire captures (bytes as they stand in a URL): a rest is a list of segments. */
export type Captures = Readonly<Record<string, string | readonly string[]>>;
/** A page identity: its key in `pathnames`, its captures. */
export interface PageRef {
  readonly key: string;
  readonly captures: Captures;
}
/** Decoded parameter values as an app writes them; a list for a catch-all. */
export type ParamValues = Readonly<Record<string, string | readonly string[] | undefined>>;
/** Translated parameter values per locale. */
export type LocaleValues = Readonly<Partial<Record<string, ParamValues>>>;
/** The routing the URL writer reads. */
export type Shape = Pick<
  Routing,
  "defaultLocale" | "localePrefix" | "trailingSlash" | "localePrefixes"
> & { readonly locales?: readonly string[] };
/** 0 navigate, 1 named switch, 2 SEO; where the URL goes; one trailing slash; translated values. */
export interface UrlOptions {
  op?: 0 | 1 | 2;
  dest?: Dest;
  slash?: boolean;
  values?: LocaleValues;
}
/** As the engine reads a URL: 0 the locale's record, 1 a page `false` there, 2 outside i18n. */
export type Resolved =
  | {
      readonly t: 0;
      readonly key: string;
      readonly captures: Captures;
      readonly via: 1 | 2 | 3;
    }
  | { readonly t: 1 | 2; readonly key: string; readonly captures: Captures }
  | undefined;

type Page = Table["P"][string];

const own = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);
/** An own property (the table is JSON: a map key never reaches the prototype). */
export const at = <T>(o: Readonly<Record<string, T>> | undefined, n: string): T | undefined =>
  o && own(o, n) ? o[n] : undefined;

/**
 * The table of a routing: the data `withComvi()` generated (`t`); none without `pathnames`.
 *
 * Development, in the browser: where the app's routing (the module `withComvi()` generates) is
 * prefix-only (`comvi.next.prefixOnly`, which the routed boundary sets), `next build` gives the
 * browser the prefix-only core (`./core.prefix`), which throws `COMVI_PREFIX_CORE_TABLE` on a
 * mapped routing. `next dev` takes this core: it throws the same, in development already.
 */
export const tableOf = (routing: Routing | null | undefined): Table | undefined => {
  const table = routing ? (routing as { t?: Table }).t : undefined;
  if (
    __DEV__ &&
    table &&
    typeof window !== "undefined" &&
    (globalThis as Record<symbol, unknown>)[Symbol.for("comvi.next.prefixOnly")]
  )
    throw new Error(
      "[@comvi/next] COMVI_PREFIX_CORE_TABLE: the app's routing has no `pathnames`, so `next build` gives the browser the prefix-only routing core (withComvi() selects it), and a routing with `pathnames` is used in the browser: in production this page fails here. Give the app's routing file those `pathnames` (the browser then takes the full core), or use the mapped routing on the server only.",
    );
  return table;
};

interface Split {
  r: string[];
  e: string[];
  k: string;
}

/** Leading slash required; `//` collapsed; one trailing slash ignored; root or a bad escape: none. */
export function split(path: string): Split | undefined {
  if (path[0] !== "/") return;
  const collapsed = path.includes("//") ? path.replace(/\/{2,}/g, "/") : path;
  const body = collapsed.slice(1, collapsed.length > 1 && collapsed.endsWith("/") ? -1 : undefined);
  if (!body) return;
  const r = body.split("/");
  let e: string[];
  try {
    e = r.map((x) => encodeURIComponent(decodeURIComponent(x)));
  } catch {
    return;
  }
  return { r, e, k: "/" + e.join("/") };
}

function match(t: TableTemplate, s: Split): Record<string, string | string[]> | undefined {
  const f = t[0];
  const tail = t[1] || 0;
  const k = f.length;
  const len = s.r.length;
  if (len < (tail === 2 ? k + 1 : k) || (len > k && !tail)) return;
  const captures: Record<string, string | string[]> = Object.create(null);
  for (let i = 0; i < k; i++) {
    const seg = f[i]!;
    if (seg[0] === ":") captures[seg.slice(1)] = s.r[i]!;
    else if (seg !== s.e[i]) return;
  }
  if (len > k) captures[t[2]!] = s.r.slice(k);
  return captures;
}

/** The page's record in a locale: its value, else its key; none where it is `false`. */
const recordOf = (page: Page, locale: string): TableTemplate | undefined => {
  const value = at(page[1], locale);
  return value === 0 ? undefined : value || page[0];
};

/** The winner among one namespace's records (`""` the keys): a literal first, then the patterns by rank. */
export function winner(c: Table, ns: string, s: Split): PageRef | undefined {
  let key: string | undefined;
  if (ns) {
    key = at(at(c.V, ns), s.k);
    const k = key === undefined ? at(c.K, s.k) : undefined;
    if (k !== undefined && !own(c.P[k]![1], ns)) key = k;
  } else key = at(c.K, s.k);
  if (key !== undefined) return { key, captures: {} };
  if (c.X)
    for (const k of at(c.X, ns) || c.X[""]!) {
      const captures = match(ns ? recordOf(c.P[k]!, ns)! : c.P[k]![0], s);
      if (captures) return { key: k, captures };
    }
}

function fill(t: TableTemplate, captures: Captures): string {
  const out = t[0].map((s) => (s[0] === ":" ? (at(captures, s.slice(1)) as string) : s));
  const rest = t[1] ? at(captures, t[2]!) : undefined;
  if (rest !== undefined) out.push(typeof rest === "string" ? rest : rest.join("/"));
  return "/" + out.join("/");
}

function pathOf(c: Table, ref: PageRef, locale: string): string | undefined {
  const record = recordOf(c.P[ref.key]!, locale);
  return record && fill(record, ref.captures);
}

/** Not `false` in `locale` (a page outside i18n is). */
export const enabledIn = (c: Table, key: string, locale: string): boolean => {
  const page = at(c.P, key);
  return !!page && at(page[1], locale) !== 0;
};

/** `false`, outside i18n. */
export const outsideI18n = (c: Table, key: string): boolean => !!((at(c.P, key)?.[2] ?? 0) & 2);

/** The key filled with the captures. */
export const canonicalOf = (c: Table, ref: PageRef): string => fill(c.P[ref.key]![0], ref.captures);

/** The page's URL in `locale` (prefix-less) only where reading it there gives the same page. */
function pathIn(c: Table, ref: PageRef, locale: string): string | undefined {
  const path = pathOf(c, ref, locale);
  const r = path && resolvePath(c, path, locale);
  return r &&
    r.key === ref.key &&
    (r.t === 2 || (r.t === 0 && canonicalOf(c, r) === canonicalOf(c, ref)))
    ? path
    : undefined;
}

/**
 * A URL read in `locale` (prefix off), moved to its fixed point: the locale's records, the keys
 * it displaces, the other locales of the shared unprefixed table (`unprefixed`), the unique
 * foreign literal. The fixed point depends on the URL's parameter values, so it runs here.
 */
export function resolvePath(
  c: Table,
  path: string,
  locale: string,
  unprefixed?: readonly string[],
): Resolved {
  const s = split(path);
  if (!s) return;
  let via: 1 | 2 | 3 = 1;
  let hit = winner(c, locale, s) || ((via = 2), winner(c, "", s));
  if (!hit && unprefixed && unprefixed.includes(locale)) {
    via = 3;
    for (const other of unprefixed) if (other !== locale && (hit = winner(c, other, s))) break;
  }
  if (!hit) {
    const key = at(c.O, s.k);
    if (key === undefined) return;
    hit = { key, captures: {} };
    via = 3;
  }
  let known = via === 1;
  for (let n = c.B; n-- > 0;) {
    if (c.P[hit.key]![2] & 1) break;
    const canonical = split(canonicalOf(c, hit));
    const owner = canonical && winner(c, "", canonical);
    if (owner && owner.key !== hit.key) {
      hit = owner;
      via = 2;
      known = false;
    }
    if (known || c.P[hit.key]![2] & 2) break;
    const p = pathOf(c, hit, locale);
    const localized = p && split(p);
    const pub = localized && winner(c, locale, localized);
    if (!pub || pub.key === hit.key) break;
    hit = pub;
    via = 2;
    known = true;
  }
  const page = c.P[hit.key]!;
  return page[2] & 2
    ? { t: 2, key: hit.key, captures: hit.captures }
    : at(page[1], locale) === 0
      ? { t: 1, key: hit.key, captures: hit.captures }
      : { t: 0, key: hit.key, captures: hit.captures, via };
}

/** The canonical path of a locale-free path in `locale` (trailing slash kept); off the map: `path`. */
export function toCanonical(
  c: Table | undefined,
  path: string,
  locale: string,
  unprefixed?: readonly string[],
): string {
  const r = c && resolvePath(c, path, locale, unprefixed);
  return r && r.t !== 2
    ? canonicalOf(c!, r) + (path.length > 1 && path.endsWith("/") ? "/" : "")
    : path;
}

/**
 * Encode `params` into `out` (every parameter of the key, or, `all` false, the ones named).
 * Development checks them with the engine's codes (`param_missing`, `param_kind`,
 * `param_value`, `param_unknown`); production encodes what it is given (a best-effort URL),
 * except a dot or empty segment, which it leaves out as a missing value.
 */
function encodeInto(
  c: Table,
  key: string,
  params: object | null | undefined,
  out: Record<string, string | readonly string[]>,
  all: boolean,
): void {
  const t = c.P[key]![0];
  const given = (params || {}) as Record<string, unknown>;
  const names: [string, number][] = [];
  for (const s of t[0]) if (s[0] === ":") names.push([s.slice(1), 0]);
  if (t[1]) names.push([t[2]!, t[1]]);
  if (__DEV__) {
    const fail = (
      code: "param_missing" | "param_value" | "param_kind" | "param_unknown",
      detail: string,
    ) => routingError("@comvi/next", code, '`pathname` "' + key + '"', detail);
    if (!all)
      for (const n in given)
        if (own(given, n) && !names.some(([m]) => m === n))
          throw fail(
            "param_unknown",
            ' ("' +
              n +
              '"; its parameters: ' +
              (names.map(([m]) => '"' + m + '"').join(", ") || "none") +
              ")",
          );
    for (const [n, kind] of names) {
      const v = own(given, n) ? given[n] : undefined;
      if (!all && v === undefined) continue;
      if (v == null || v === "" || (Array.isArray(v) && !v.length)) {
        if (!(kind & 1)) throw fail("param_missing", ' "' + n + '"');
        delete out[n];
        continue;
      }
      const list = kind > 1;
      const parts: unknown[] = Array.isArray(v)
        ? Array.from(v, (x) => (x === undefined ? "" : x))
        : [v];
      if (Array.isArray(v) !== list || parts.some((x) => typeof x !== "string"))
        throw fail("param_kind", ' ("' + n + '")');
      const bad = parts.find((x) => x === "" || x === "." || x === "..");
      if (bad !== undefined)
        throw fail("param_value", ' ("' + n + '": ' + JSON.stringify(list ? parts : bad) + ")");
      let encoded: string[];
      try {
        encoded = (parts as string[]).map(encodeURIComponent);
      } catch {
        throw fail("param_value", ' ("' + n + '": ' + JSON.stringify(list ? parts : v) + ")");
      }
      out[n] = list ? encoded : encoded[0]!;
    }
    return;
  }
  for (const [n] of names) {
    const v = own(given, n) ? given[n] : undefined;
    if (!all && v === undefined) continue;
    // A dot segment (development's `param_value`) is left out too: `..` would leave the page.
    if (
      v == null ||
      (Array.isArray(v) && !v.length) ||
      [v].flat().some((x) => x === "" || x === "." || x === "..")
    )
      delete out[n];
    else
      try {
        out[n] = Array.isArray(v)
          ? v.map((x) => encodeURIComponent(x as string))
          : encodeURIComponent(v as string);
      } catch {
        // a lone surrogate: the value is left out
      }
  }
}

/** A template href: the page by its key, `params` encoded; `href_template` (development) for a key not in the map. */
export function templateRef(c: Table, pathname: string, params: ParamValues): PageRef {
  if (__DEV__ && !at(c.P, pathname))
    throw routingError("@comvi/next", "href_template", '`pathname` "' + pathname + '"');
  const captures: Record<string, string | readonly string[]> = Object.create(null);
  encodeInto(c, pathname, params, captures, true);
  return { key: pathname, captures };
}

/** `ref` with `values[locale]` encoded over its captures by name. */
export function localizedRef(
  c: Table,
  ref: PageRef,
  values: LocaleValues | undefined,
  locale: string,
): PageRef {
  const given = values && own(values, locale) ? values[locale] : undefined;
  if (!given) return ref;
  const captures: Record<string, string | readonly string[]> = Object.create(null);
  for (const n in ref.captures) if (own(ref.captures, n)) captures[n] = ref.captures[n]!;
  encodeInto(c, ref.key, given, captures, false);
  return { key: ref.key, captures };
}

/**
 * `values` without the locales {@link localizedRef} rejects, and those locales. Never throws.
 * Production checks nothing: every locale's values are used.
 */
export function usableValues(
  c: Table,
  ref: PageRef,
  values: LocaleValues | undefined,
): { values?: LocaleValues; bad: Set<string> } {
  const bad = new Set<string>();
  if (!values || !__DEV__) return { values, bad };
  const good: Record<string, ParamValues | undefined> = {};
  for (const l of Object.keys(values))
    try {
      localizedRef(c, ref, values, l);
      good[l] = values[l];
    } catch {
      bad.add(l);
    }
  return { values: good, bad };
}

/** The page's prefix-less path in `locale` and whether it is outside i18n (`m: "never"`); none: no URL. */
function urlPath(
  c: Table,
  r: Shape,
  ref: PageRef,
  locale: string,
  o: UrlOptions,
  rule: boolean,
): [string, boolean] | undefined {
  const outside = outsideI18n(c, ref.key);
  if (outside && o.op) return;
  const path = pathIn(c, ref, locale);
  if (path === undefined) return;
  if (
    rule &&
    r.locales &&
    // the locale's PUBLIC URL (a switch's too), on its own domain: the engine's `finishUrl`
    // prefix decision for `op` 0 or 2 and a destination without an origin, in its mode (a
    // page outside i18n: none)
    (outside || prefixAt(r, locale, o.dest) !== 1) &&
    localeOf(path.split("/")[1]!, r.locales, r.localePrefixes)
  )
    return;
  return [path, outside];
}

/** The URL of a page identity in `locale`; `rule`: the engine's `pageUrl` (else its `formatUrl` of a written path). */
export function pageHref(
  c: Table,
  r: Shape,
  ref: PageRef,
  locale: string,
  o: UrlOptions,
  rule: boolean,
): string {
  const found = urlPath(
    c,
    r,
    o.values ? localizedRef(c, ref, o.values, locale) : ref,
    locale,
    o,
    rule,
  );
  return found
    ? finishUrl(found[1] ? { ...r, m: "never" } : r, found[0] + (o.slash ? "/" : ""), locale, o)
    : "";
}

/** THE URL of a page identity in `locale`: `""` where it has none. */
export const pageUrl = (
  c: Table,
  r: Shape,
  ref: PageRef,
  locale: string,
  o: UrlOptions = {},
): string => pageHref(c, r, ref, locale, o, true);

/**
 * May a landing that shows `ref` in `shown` record `shown` over the `cookie` locale (the
 * engine's `recordsLocale`)? Not where the page has no URL in the cookie's locale, unless the
 * navigation came from another locale of the same page.
 */
export function recordsLocale(
  c: Table | undefined,
  r: Shape,
  ref: PageRef | undefined,
  shown: string,
  cookie: string | undefined,
  previous?: { readonly ref: PageRef; readonly locale: string },
  destOf?: DestOf,
): boolean {
  if (!c || !ref || cookie === undefined || cookie === shown) return true;
  if (r.locales && !r.locales.includes(cookie)) return true;
  if (previous && previous.locale !== shown && samePage(previous.ref, ref)) return true;
  return !!urlPath(c, r, ref, cookie, { op: 0, dest: destOf && destOf(cookie, 0) }, true);
}

function samePage(a: PageRef, b: PageRef): boolean {
  if (a.key !== b.key) return false;
  const ka = Object.keys(a.captures);
  return (
    ka.length === Object.keys(b.captures).length &&
    ka.every((k) => {
      const x = a.captures[k];
      const y = b.captures[k];
      return typeof x === "string" || typeof y === "string"
        ? x === y
        : !!x && !!y && x.length === y.length && x.every((s, i) => s === y[i]);
    })
  );
}

/*
 * The map seam: what the href contract (`./utils`) and the switch (`./switch`) ask the map,
 * through `@comvi/next/routing-core`. An app without `pathnames` has no table, and `withComvi()`
 * aliases the specifier in its production browser build to `./core.prefix`, where every one of
 * these answers "not the map's" (as this core does without a table).
 */

/** A template href (`{ pathname: key, params }`) of a pattern key: its URL; `undefined`: not the map's. */
export function templateHref(
  routing: Routing,
  path: string,
  locale: string,
  op: 0 | 1 | 2,
  dest: Dest | undefined,
  params: ParamValues,
): string | undefined {
  const c = tableOf(routing);
  const slash = path.length > 1 && path.endsWith("/");
  const key = slash ? path.slice(0, -1) : path;
  const page = c && at(c.P, key);
  return page && !(page[2] & 1)
    ? pageHref(c!, routing, templateRef(c!, key, params), locale, { op, dest, slash }, true)
    : undefined;
}

/** A path the app wrote that is a key or a pattern's concrete path: its URL; `undefined`: not the map's. */
export function matchHref(
  routing: Routing,
  path: string,
  locale: string,
  op: 0 | 1 | 2,
  dest: Dest | undefined,
): string | undefined {
  const c = tableOf(routing);
  // a path that is not clean is never read as a key, nor matched against a pattern
  const s = c && cleanPath(path) === path && split(path);
  const hit = s && winner(c!, "", s);
  return hit
    ? pageHref(
        c!,
        routing,
        hit,
        locale,
        { op, dest, slash: path.length > 1 && path.endsWith("/") },
        false,
      )
    : undefined;
}

/** Development: the locale and page whose own path in that locale `path` is (another locale's slug); none off the map. */
export function foreignPage(
  routing: Routing,
  path: string,
): { locale: string; key: string; canonical: string } | undefined {
  const c = tableOf(routing);
  if (c)
    for (const l of routing.locales) {
      const own = resolvePath(c, path, l);
      if (own && own.t === 0 && own.via === 1)
        return { locale: l, key: own.key, canonical: canonicalOf(c, own) };
    }
}

/** The page a locale-free path is in `locale` (the switch's reading); `compiled`: the table. */
export function pageAt(
  routing: Routing,
  rest: string,
  locale: string,
  unprefixed?: readonly string[],
): { compiled: Table | undefined; ref: PageRef | undefined } {
  const compiled = tableOf(routing);
  const found =
    compiled &&
    resolvePath(
      compiled,
      rest,
      locale,
      unprefixed || unprefixedLocales(routing.localePrefix, routing.locales),
    );
  return {
    compiled,
    ref: found ? { key: found.key, captures: found.captures } : undefined,
  };
}

/**
 * Development (`warnNoUrl`): the map's page of an href with no URL (`object`: an object href,
 * whose `pathname` may be a key as written), and whether that is the app's own configuration
 * (`quiet`: outside i18n, or `false` in `locale`); none off the map.
 */
export function hrefPage(
  routing: Routing,
  path: string,
  object: boolean,
  locale: string,
): { key: string; quiet: boolean } | undefined {
  const c = tableOf(routing);
  const s = c && split(path.replace(/[?#][\s\S]*$/, ""));
  const key = c && (at(c.P, path) && object ? path : s && winner(c, "", s)?.key);
  const page = key !== undefined && c ? c.P[key] : undefined;
  return page && { key: key!, quiet: !!(page[2] & 2) || at(page[1], locale) === 0 };
}
