import {
  cleanPath,
  encodePath,
  encodeSegment,
  finishUrl,
  impliedLocale,
  localeOf,
  prefixUse,
  routingError,
  splitPathAndSuffix,
  trimHref,
} from "@comvi/locale-routing";
import type { Dest, DestOf } from "./context";
import type { Routing } from "./types";

declare const __DEV__: boolean;

/**
 * The routing core of `@comvi/next`'s browser helpers: the shared engine's
 * resolver and URL writer (`resolvePath`, `pageUrl`, `formatUrl`, the parameter encoder) as the
 * browser runs them, on a map that was validated at build. Nothing here validates, ranks with
 * prose or reads domains data: the map's templates are read once per map object (no grammar
 * checks), the pattern lists are ranked by the engine's sort key, the errors are the engine's
 * codes (the sentence in development). The middleware keeps the engine; the oracle test
 * (`tests/core-oracle.test.ts`) holds this to the engine's answers, category by category.
 * Next's grammar only (`[...x]` one or more, `[[...x]]` zero or more); a URL is decoded and
 * answered in one locale.
 */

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
  | { readonly t: 0; readonly key: string; readonly captures: Captures; readonly via: 1 | 2 | 3 }
  | { readonly t: 1 | 2; readonly key: string; readonly captures: Captures }
  | undefined;

/** A template: fixed segments (encoded literal, or `{ n }`), the tail (0, 2 `[...n]`, 3 `[[...n]]`). */
interface Tpl {
  f: (string | { n: string })[];
  t: 0 | 2 | 3;
  n: string;
}
interface Page {
  k: Tpl;
  /** locale → the value's template; `null` where the page is `false` */
  v: Map<string, Tpl | null>;
  /** outside i18n */
  x?: 1;
}
/** The map, read: pages, the literal tables, the ranked pattern lists (built on first use). */
export interface Table {
  p: Map<string, Page>;
  k: Map<string, string>;
  l: Map<string, Map<string, string>>;
  o: Map<string, Set<string>>;
  x?: Map<string, [string, Tpl, number[]][]>;
  b: number;
}

type Map_ = Readonly<Record<string, Readonly<Partial<Record<string, string | false>>> | false>>;

/** Tests only: the maps read so far (one per map object). Counted in development builds. */
export const reads = { n: 0 };
const tables = new WeakMap<object, Table>();

/** A validated template: no grammar check. */
function parse(path: string): Tpl {
  const f: Tpl["f"] = [];
  let t: Tpl["t"] = 0;
  let n = "";
  for (const s of path.split("/").slice(1)) {
    const m = /^\[(\[)?(\.{3})?(\w+)\]\]?$/.exec(s);
    if (!m) f.push(encodeSegment(s));
    else if (m[2]) {
      t = m[1] ? 3 : 2;
      n = m[3]!;
    } else f.push({ n: m[3]! });
  }
  return { f, t, n };
}

const isLiteral = (t: Tpl) => !t.t && t.f.every((s) => typeof s === "string");

const add = (map: Map<string, Set<string>>, key: string, value: string) => {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(value);
};

/** The map's table, read once per map object; `undefined` without a map or for an empty one. */
export function tableOf(m: Map_ | undefined): Table | undefined {
  if (!m) return;
  let c = tables.get(m);
  if (c) return c;
  const keys = Object.keys(m);
  if (!keys.length) return;
  if (__DEV__) reads.n++;
  c = { p: new Map(), k: new Map(), l: new Map(), o: new Map(), b: 1 };
  let patterns = false;
  for (const key of keys) {
    const page: Page = { k: parse(key), v: new Map() };
    c.p.set(key, page);
    const literal = isLiteral(page.k);
    if (literal) c.k.set(encodePath(key), key);
    else {
      patterns = true;
      c.b++;
    }
    const byLocale = m[key];
    if (byLocale === false) page.x = 1;
    for (const locale in byLocale || {}) {
      const value = (byLocale as Record<string, string | false>)[locale];
      if (value === false) page.v.set(locale, null);
      if (typeof value !== "string") continue;
      page.v.set(locale, parse(value));
      if (!literal) continue;
      const encoded = encodePath(value);
      let byValue = c.l.get(locale);
      if (!byValue) c.l.set(locale, (byValue = new Map()));
      byValue.set(encoded, key);
      add(c.o, encoded, key);
    }
  }
  if (patterns) c.x = new Map();
  tables.set(m, c);
  return c;
}

interface Split {
  r: string[];
  e: string[];
  k: string;
}

/** Leading slash required; `//` collapsed; one trailing slash ignored; root or a bad escape: none. */
function split(path: string): Split | undefined {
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

function match(t: Tpl, s: Split): Record<string, string | string[]> | undefined {
  const k = t.f.length;
  const len = s.r.length;
  if (len < (t.t === 2 ? k + 1 : k) || (len > k && !t.t)) return;
  const captures: Record<string, string | string[]> = Object.create(null);
  for (let i = 0; i < k; i++) {
    const seg = t.f[i]!;
    if (typeof seg === "string") {
      if (seg !== s.e[i]) return;
    } else captures[seg.n] = s.r[i]!;
  }
  if (len > k) captures[t.n] = s.r.slice(k);
  return captures;
}

const recordOf = (page: Page, locale: string): Tpl | undefined => {
  const value = page.v.get(locale);
  return value === null ? undefined : value || page.k;
};

/** The engine's sort key: literal 4, `[name]` 3, a catch-all 0, the end 1. */
const rank = (t: Tpl) => [
  ...t.f.map((s) => (typeof s === "string" ? 4 : 3)),
  ...(t.t ? [0] : []),
  1,
];

function ranked(a: number[], b: number[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return b[i]! - a[i]!;
  return 0;
}

function patternsOf(c: Table, ns: string): [string, Tpl, number[]][] {
  let list = c.x!.get(ns);
  if (!list) {
    list = [];
    for (const [key, page] of c.p) {
      const p = ns ? recordOf(page, ns) : page.k;
      if (p && !isLiteral(p)) list.push([key, p, rank(p)]);
    }
    list.sort((a, b) => ranked(a[2], b[2]));
    c.x!.set(ns, list);
  }
  return list;
}

/** The winner among one namespace's records (`""` the keys): a literal first, then the patterns by rank. */
function winner(c: Table, ns: string, s: Split): PageRef | undefined {
  let key: string | undefined;
  if (ns) {
    key = c.l.get(ns)?.get(s.k);
    const k = key === undefined ? c.k.get(s.k) : undefined;
    if (k !== undefined && !c.p.get(k)!.v.has(ns)) key = k;
  } else key = c.k.get(s.k);
  if (key !== undefined) return { key, captures: {} };
  if (c.x)
    for (const [key, p] of patternsOf(c, ns)) {
      const captures = match(p, s);
      if (captures) return { key, captures };
    }
}

const own = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);

function fill(t: Tpl, captures: Captures): string {
  const at = (n: string) => (own(captures, n) ? captures[n] : undefined);
  const out = t.f.map((s) => (typeof s === "string" ? s : (at(s.n) as string)));
  const rest = t.t ? at(t.n) : undefined;
  if (rest !== undefined) out.push(typeof rest === "string" ? rest : rest.join("/"));
  return "/" + out.join("/");
}

function pathOf(c: Table, ref: PageRef, locale: string): string | undefined {
  const record = recordOf(c.p.get(ref.key)!, locale);
  return record && fill(record, ref.captures);
}

/** Not `false` in `locale` (a page outside i18n is). */
export const enabledIn = (c: Table, key: string, locale: string): boolean => {
  const page = c.p.get(key);
  return !!page && page.v.get(locale) !== null;
};

/** `false`, outside i18n. */
export const outsideI18n = (c: Table, key: string): boolean => !!c.p.get(key)?.x;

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

/** The key filled with the captures. */
export const canonicalOf = (c: Table, ref: PageRef): string =>
  fill(c.p.get(ref.key)!.k, ref.captures);

/**
 * A URL read in `locale` (prefix off), moved to its fixed point: the locale's records, the keys
 * it displaces, the other locales of the shared unprefixed table (`unprefixed`), the unique
 * foreign literal.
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
    const owners = c.o.get(s.k);
    if (!owners || owners.size !== 1) return;
    hit = { key: [...owners][0]!, captures: {} };
    via = 3;
  }
  let known = via === 1;
  for (let n = c.b; n-- > 0;) {
    if (isLiteral(c.p.get(hit.key)!.k)) break;
    const canonical = split(canonicalOf(c, hit));
    const owner = canonical && winner(c, "", canonical);
    if (owner && owner.key !== hit.key) {
      hit = owner;
      via = 2;
      known = false;
    }
    if (known || c.p.get(hit.key)!.x) break;
    const path = pathOf(c, hit, locale);
    const localized = path && split(path);
    const pub = localized && winner(c, locale, localized);
    if (!pub || pub.key === hit.key) break;
    hit = pub;
    via = 2;
    known = true;
  }
  const page = c.p.get(hit.key)!;
  return page.x
    ? { t: 2, key: hit.key, captures: hit.captures }
    : page.v.get(locale) === null
      ? { t: 1, key: hit.key, captures: hit.captures }
      : { t: 0, key: hit.key, captures: hit.captures, via };
}

/** An href the app wrote: the keys, then a literal value of exactly one page. */
export function resolveHref(c: Table, path: string): PageRef | undefined {
  const s = split(path);
  if (!s) return;
  const hit = winner(c, "", s);
  if (hit) return hit;
  const owners = c.o.get(s.k);
  return owners && owners.size === 1 ? { key: [...owners][0]!, captures: {} } : undefined;
}

/** The canonical path of a locale-free path in `locale` (trailing slash kept); off the map: `path`. */
export function toCanonical(c: Table | undefined, path: string, locale: string): string {
  const r = c && resolvePath(c, path, locale);
  return r && r.t !== 2
    ? canonicalOf(c!, r) + (path.length > 1 && path.endsWith("/") ? "/" : "")
    : path;
}

/** Encode `params` into `out` (every parameter of the key, or, `all` false, the ones named). */
function encodeInto(
  c: Table,
  key: string,
  params: object,
  out: Record<string, string | readonly string[]>,
  all: boolean,
): void {
  const t = c.p.get(key)!.k;
  if (params == null) params = {};
  const fail = (
    code: "param_missing" | "param_value" | "param_kind" | "param_unknown",
    detail: string,
  ) => routingError("@comvi/next", code, '`pathname` "' + key + '"', detail);
  const names: [string, number][] = t.f.flatMap((s) => (typeof s === "string" ? [] : [[s.n, 0]]));
  if (t.t) names.push([t.n, t.t]);
  if (!all)
    for (const n in params)
      if (own(params, n) && !names.some(([m]) => m === n))
        throw fail(
          "param_unknown",
          __DEV__
            ? ' ("' +
                n +
                '"; its parameters: ' +
                (names.map(([m]) => '"' + m + '"').join(", ") || "none") +
                ")"
            : "",
        );
  for (const [n, kind] of names) {
    const v = own(params, n) ? (params as Record<string, unknown>)[n] : undefined;
    if (!all && v === undefined) continue;
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) {
      if (!(kind & 1)) throw fail("param_missing", __DEV__ ? ' "' + n + '"' : "");
      delete out[n];
      continue;
    }
    const list = kind > 1;
    const parts: unknown[] = Array.isArray(v)
      ? Array.from(v, (x) => (x === undefined ? "" : x))
      : [v];
    if (Array.isArray(v) !== list || parts.some((x) => typeof x !== "string"))
      throw fail("param_kind", __DEV__ ? ' ("' + n + '")' : "");
    const bad = parts.find((x) => x === "" || x === "." || x === "..");
    if (bad !== undefined)
      throw fail(
        "param_value",
        __DEV__ ? ' ("' + n + '": ' + JSON.stringify(list ? parts : bad) + ")" : "",
      );
    let encoded: string[];
    try {
      encoded = (parts as string[]).map(encodeURIComponent);
    } catch {
      throw fail(
        "param_value",
        __DEV__ ? ' ("' + n + '": ' + JSON.stringify(list ? parts : v) + ")" : "",
      );
    }
    out[n] = list ? encoded : encoded[0]!;
  }
}

/** A template href: the page by its key, `params` encoded; `href_template` for a key not in the map. */
export function templateRef(c: Table, pathname: string, params: ParamValues): PageRef {
  if (!c.p.has(pathname))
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

/** `values` without the locales {@link localizedRef} rejects, and those locales. Never throws. */
export function usableValues(
  c: Table,
  ref: PageRef,
  values: LocaleValues | undefined,
): { values?: LocaleValues; bad: Set<string> } {
  const bad = new Set<string>();
  if (!values) return { bad };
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

/** The page's prefix-less path in `locale` and the routing that prefixes it; none: no URL. */
function urlPath(
  c: Table,
  r: Shape,
  ref: PageRef,
  locale: string,
  o: UrlOptions,
  rule: boolean,
): [string, Shape] | undefined {
  const outside = outsideI18n(c, ref.key);
  if (outside && o.op) return;
  const path = pathIn(c, ref, locale);
  if (path === undefined) return;
  const shape: Shape = outside ? { ...r, localePrefix: "never" } : r;
  if (
    rule &&
    r.locales &&
    // the locale's PUBLIC URL (a switch's too), on its own domain: the engine's `finishUrl`
    // prefix decision for `op` 0 or 2 and a destination without an origin
    prefixUse(shape.localePrefix, locale === impliedLocale(shape, o.dest)) !== 1 &&
    localeOf(path.split("/")[1]!, r.locales, r.localePrefixes)
  )
    return;
  return [path, shape];
}

function pageHref(c: Table, r: Shape, ref: PageRef, locale: string, o: UrlOptions, rule: boolean) {
  const found = urlPath(
    c,
    r,
    o.values ? localizedRef(c, ref, o.values, locale) : ref,
    locale,
    o,
    rule,
  );
  return found ? finishUrl(found[1], found[0] + (o.slash ? "/" : ""), locale, o) : "";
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

/**
 * The URL of an href the app wrote (the engine's `formatUrl`): an external, `?`- or `#`-only
 * href unchanged; a path the map knows its page's URL; any other path prefixed; then the suffix
 * by the operation.
 */
export function formatUrl(
  c: Table | undefined,
  r: Shape,
  href: string,
  locale: string,
  o: UrlOptions = {},
): string {
  href = trimHref(href);
  if (
    /^[a-z][a-z0-9+.-]*:/i.test(href) ||
    href.startsWith("//") ||
    href[0] === "?" ||
    href[0] === "#"
  )
    return href;
  const parts = splitPathAndSuffix(href);
  const pathname = cleanPath(parts.pathname);
  const ref = c && resolveHref(c, pathname);
  const url = ref
    ? pageHref(
        c!,
        r,
        ref,
        locale,
        { ...o, slash: pathname.length > 1 && pathname.endsWith("/") },
        !!o.values,
      )
    : finishUrl(r, pathname, locale, o);
  // the query and hash kept, dropped for SEO (the engine's `suffixFor` without a query parameter)
  return url && url + (o.op === 2 ? "" : parts.suffix);
}
