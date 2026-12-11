import { routingError } from "./validate";

/**
 * Defined by `@comvi/next`'s two builds; absent elsewhere. An error's detail (the prose after its
 * code) is written where it is unset (Nuxt, tests) or true; Next's production build folds every
 * `(typeof __DEV__ === "undefined" || __DEV__)` to `false` and ships the code alone (O6).
 */
declare const __DEV__: boolean | undefined;

/**
 * Locale-specific slug overrides per canonical path,
 * e.g. `{ "/about": { de: "/ueber-uns" } }`.
 */
export type PathnamesMap = Record<string, Record<string, string | false> | false>;

// ---------------------------------------------------------------------------
// `pathnames`: one compiled form per map object.
//
// The map is written in readable text (`/über-uns`) and validated by
// `validatePathnames`. Every comparison runs on ONE encoded form: each segment
// decoded (when it decodes) and re-encoded with `encodeURIComponent`, so the
// readable config, the percent-encoded request path and a hand-encoded href all
// meet. Generated map values are emitted in that encoded form.
//
// Compiled once per map object and grammar into lookup tables, so a call does no
// pass over the map; a map without brackets never builds a pattern list.
// ---------------------------------------------------------------------------

/**
 * One segment in the comparison form. In a malformed `%` sequence every `%` stays as written
 * and the rest is encoded; a string no URL can carry (a lone surrogate) throws a `URIError`
 * rather than passing through unencoded.
 */
export const encodeSegment = (segment: string): string => {
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return segment.replace(/[^%]+/g, encodeURIComponent);
  }
  return encodeURIComponent(decoded);
};

/** A path in the one encoded form every `pathnames` comparison uses. */
export const encodePath = (path: string): string => path.split("/").map(encodeSegment).join("/");

/**
 * A template's tail: 0 none, 1 `[[name]]` (zero or one segment), 2 `[...name]` (one or
 * more), 3 zero or more: `[[...name]]`, or `[...name]` under `emptyRest`.
 */
export type Tail = 0 | 1 | 2 | 3;

/**
 * A key or a value of `pathnames`, parsed. `f`: the fixed segments, a
 * literal in the encoded form or `{ n }` for `[n]`; `t` and `n`: the tail and its name.
 * At most one tail and it is last, so a URL parses against a template in one way only.
 */
export interface Template {
  readonly f: readonly (string | { readonly n: string })[];
  readonly t: Tail;
  readonly n: string;
}

/**
 * THE template parser, shared by validation and compilation. A grammar violation
 * comes back as `[code, detail]` for `validatePathnames` to throw; compilation only ever
 * sees validated input. The grammar of `[...]` depends on the adapter: `[[name]]` is
 * Nuxt's (`emptyRest`), `[[...name]]` Next's.
 */
export function parseTemplate(
  path: string,
  emptyRest: boolean,
): Template | [code: "segment" | "optional_not_last", detail: string] {
  const f: (string | { n: string })[] = [];
  const names: string[] = [];
  let t: Tail = 0;
  let n = "";
  for (const segment of path.split("/").slice(1)) {
    if (t) {
      let at = "";
      if (typeof __DEV__ === "undefined" || __DEV__) {
        at = ` ("${segment}" follows it)`;
      }
      return ["optional_not_last", at];
    }
    if (!/[[\]]/.test(segment)) {
      f.push(encodeSegment(segment));
      continue;
    }
    const m = /^\[(\[)?(\.{3})?(\w+)\](\])?$/.exec(segment);
    // Not a whole-segment parameter, unbalanced, a name used twice, or the other adapter's
    // optional form (`[[name]]` is Nuxt's, `[[...name]]` Next's).
    if (
      !m ||
      !m[1] !== !m[4] ||
      names.includes(m[3]!) ||
      (m[1] && (m[2] ? emptyRest : !emptyRest))
    ) {
      return ["segment", typeof __DEV__ === "undefined" || __DEV__ ? ` ("${segment}")` : ""];
    }
    // Next and vue-router keep params in ordinary objects, which drop `__proto__`.
    if (m[3] === "__proto__")
      return [
        "segment",
        typeof __DEV__ === "undefined" || __DEV__
          ? ` ("${segment}": a parameter cannot be named __proto__, the routers drop it from the params)`
          : "",
      ];
    names.push(m![3]!);
    if (!m![1] && !m![2]) f.push({ n: m![3]! });
    else {
      t = m![1] ? (m![2] ? 3 : 1) : emptyRest ? 3 : 2;
      n = m![3]!;
    }
  }
  return { f, t, n };
}

// ---------------------------------------------------------------------------
// The two rules of Nuxt's route generation that the property gate proves.
// Build time only: nothing at runtime imports them.
// ---------------------------------------------------------------------------

/**
 * For Nuxt's route table: is this `pathnames` template a catch-all at the root (`/[...x]`)? Its route
 * must then match at least one non-empty segment (`:x([^/]+)+`, see {@link catchAllPattern}): the logical pathname of a map
 * page is never empty (the root is not in the map), and `/de/:x(.*)*` would take `/de` from
 * the index page. (A root `[[x]]` is rejected by `validatePathnames`.)
 */
export const rootTail = (template: string): boolean => /^\/\[\.{3}\w+\]$/.test(template);

/**
 * The vue-router pattern of a catch-all (`:x` + this). At the root: one or more
 * NON-EMPTY segments, `([^/]+)+`, so `/de/` (and `/de`) stay the index page's and a trailing
 * slash adds no empty segment. Elsewhere Nuxt's own `(.*)*`: its wildcard scores below the
 * exact parent (`/p` beats `/p/[...xs]` at `/p`); a non-empty pattern there would outrank
 * the parent.
 *
 * With `heads` (the record is UNPREFIXED; `heads` as for {@link localeFreeSegment}) the root
 * catch-all's FIRST segment is also no locale prefix, in any case: `(LF(?:/[^/]+)*(?=/?$))+`
 * with LF {@link localeFreeSegment}. vue-router splits a repeated value on `/`, and the first
 * application of the repeated pattern is anchored after the leading `/`, so no lookbehind is
 * needed (Safari before 16.4 has none). The first application takes EVERY segment to the end
 * (`(?=/?$)`): vue-router repeats a custom pattern as `RE(?:/RE)*`, and without the anchor
 * the inner `(?:/[^/]+)*` and the repetition could split n segments 2^(n-1) ways, all tried
 * before a failing path (`/a/a/…//`) is rejected. With it there is one split, and matching
 * is linear in the path. The record is never a parent with relative children: the Nuxt
 * module gives every child an absolute path of its own.
 *
 * The Nuxt module and the property gate both call this function; the gate checks every
 * pattern in vue-router 4 and 5, its matches and its counted work.
 */
export const catchAllPattern = (template: string, heads?: readonly string[]): string =>
  !rootTail(template)
    ? "(.*)*"
    : heads
      ? `(${localeFreeSegment(heads)}(?:/[^/]+\\)*(?=/?$\\))+`
      : "([^/]+)+";

/**
 * For Nuxt's route table: the vue-router pattern (inside `:name(…)`, `)` escaped as its path parser
 * wants) for a parameter that is the FIRST segment of an UNPREFIXED record: one segment
 * that is not a locale prefix, in any case. Else `/[section]/help` of the default locale answers
 * `/de/help` with `section = de`, where the matcher reads the prefix `de`.
 */
export const localeFreeSegment = (locales: readonly string[]): string =>
  "(?!(?:" +
  // in any case: `de` → `[dD][eE]`; a code is letters and digits joined by
  // `-` or `_` (`locale_chars`), a custom prefix may also have an inner `.`, escaped
  locales
    .map((l) =>
      l
        .replace(/[a-z]/gi, (c) => "[" + c.toLowerCase() + c.toUpperCase() + "]")
        .replace(/[\\.]/g, "\\$&"),
    )
    .join("|") +
  "\\)(?:/|$\\)\\)[^/]+";

/**
 * The sort key of a key: per fixed segment literal 4, `[name]` 3; then the tail,
 * `[[name]]` 2, a catch-all 0; then the end marker 1. Compared left to right, the larger
 * number at the first difference ranks higher.
 */
export const rankOf = (t: Template): number[] => [
  ...t.f.map((s) => (typeof s === "string" ? 4 : 3)),
  ...(t.t === 1 ? [2] : t.t ? [0] : []),
  1,
];

/** Negative when `a` ranks higher, positive when `b` does, 0 for equal rank. */
export function compareRank(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return b[i]! - a[i]!;
  return 0;
}

/** Wire form: bytes as they stand in a URL. A rest is an array of segments; an absent tail has no key. */
export type Captures = Readonly<Record<string, string | readonly string[]>>;
/** Page identity. `key` is the `pathnames` key as written. */
export interface PageRef {
  readonly key: string;
  readonly captures: Captures;
}

declare const compiledBrand: unique symbol;
/** A `pathnames` map compiled for one adapter's grammar. Opaque. */
export interface CompiledPathnames {
  readonly [compiledBrand]: true;
}

/**
 * An incoming URL read in a locale. `t: 0` enabled there, with `via` 1 (the
 * locale's own record), 2 (a displaced key, or the page moved to its fixed point) or 3
 * (another locale's record); `undefined` not in the map. The routing rules:
 * - `t: 1` the page is `false` in the render locale. With the locale from the URL's prefix or
 *   the app's own detector: 404. Otherwise ONE reselection: the same sources in the same
 *   order, a candidate kept only where the page has a URL (`ok = l => pathIn(c, ref, l) !==
 *   undefined`), the page kept (`key`, `captures`), the path not read again; no candidate: 404.
 * - `t: 2` the page is `false` (outside i18n): with a locale prefix 404. Without one, at the
 *   page's own URL (`pathOf`, any locale; one trailing slash ignored) the request bypasses
 *   i18n entirely (no locale, no cookie, no rewrite, no redirect); at another URL (the fixed
 *   point moved to that page: the canonical owner of what the request named, or the public
 *   winner of its path in the locale, as `/b/c/b` → `/c/b/b`) ONE redirect to the page's
 *   URL, unprefixed, writing no cookie.
 */
export type Resolved =
  | { readonly t: 0; readonly key: string; readonly captures: Captures; readonly via: 1 | 2 | 3 }
  | { readonly t: 1; readonly key: string; readonly captures: Captures }
  | { readonly t: 2; readonly key: string; readonly captures: Captures }
  | undefined;

/** A pattern record in a ranked list: the page's key, the template, its sort key. */
interface Pattern {
  key: string;
  p: Template;
  r: number[];
}
interface Page {
  /** the key's template */
  k: Template;
  /** locale → the value's template; `null`: the locale is `false` (no record there) */
  v: Map<string, Template | null>;
  /** 1: the page is `false`, outside i18n (its key is its record in every locale) */
  x?: 1;
}
/** One-letter fields: they are not mangled, and this ships to the Edge. */
interface Compiled {
  /** key → page */
  p: Map<string, Page>;
  /** encoded literal key → key */
  k: Map<string, string>;
  /** locale → encoded literal value → key */
  l: Map<string, Map<string, string>>;
  /** encoded literal value → the keys of the pages that have it, in any locale */
  o: Map<string, Set<string>>;
  /** encoded literal value → the locales that have it */
  s: Map<string, Set<string>>;
  /** the pattern lists, ranked: `""` for the keys, else a locale's records; built on first use */
  x: Map<string, Pattern[]> | undefined;
  /** the hop bound of the fixed point: pattern pages + 1 */
  b: number;
  /** the locales that have a value in some page, each once (`slugLocale` walks them) */
  v: Set<string>;
  /** the grammar: `[...x]` matches zero segments (Nuxt); names the package in an error */
  e: boolean;
}

/**
 * Work counters for the counting tests (work, never time): maps
 * compiled, pattern tests run, fixed points that hit their bound (never, by construction),
 * template pairs the validator examined (`pairs`).
 */
export const routingWork = { compile: 0, tests: 0, capped: 0, pairs: 0 };

/** Counting is development work: Next's production build folds the test to `false` and drops it. */

const cache = new WeakMap<object, [Compiled?, Compiled?]>();
const isLiteral = (t: Template) => !t.t && t.f.every((s) => typeof s === "string");

/**
 * Compile a map once per object and grammar (`emptyRest`: `[...x]` also matches zero
 * segments, as in Nuxt). `undefined` for no map or an empty one, so an app without
 * `pathnames` compiles nothing. The input is validated already.
 */
export function compilePathnames(
  p: PathnamesMap | undefined,
  emptyRest: boolean,
): CompiledPathnames | undefined {
  // A hand-built `Routing` reaches here unvalidated: a template outside the grammar is the
  // validator's configuration error, named by the grammar's adapter. In the
  // development build, like every configuration check that reaches the Edge (production
  // runs what development accepted).
  const parse = (path: string, key: string, locale?: string): Template => {
    const t = parseTemplate(path, emptyRest);
    if ((typeof __DEV__ === "undefined" || __DEV__) && Array.isArray(t)) {
      const where = '`pathnames["' + key + '"]' + (locale ? '["' + locale + '"]' : "") + "`";
      throw routingError(emptyRest ? "@comvi/nuxt" : "@comvi/next", t[0], where, t[1]);
    }
    return t as Template;
  };
  if (!p) return undefined;
  let entry = cache.get(p);
  let c = entry && entry[+emptyRest];
  if (c) return c as never;
  const keys = Object.keys(p);
  if (!keys.length) return undefined;
  if (typeof __DEV__ === "undefined" || __DEV__) routingWork.compile++;
  c = {
    p: new Map(),
    k: new Map(),
    l: new Map(),
    o: new Map(),
    s: new Map(),
    x: undefined,
    b: 1,
    v: new Set(),
    e: emptyRest,
  };
  let patterns = false;
  for (const key of keys) {
    const page: Page = { k: parse(key, key), v: new Map() };
    c.p.set(key, page);
    const literal = isLiteral(page.k);
    if (literal) c.k.set(encodePath(key), key);
    else {
      patterns = true;
      c.b++;
    }
    const byLocale = p[key];
    if (byLocale === false) page.x = 1;
    for (const locale in byLocale || {}) {
      const value = (byLocale as Record<string, string | false | undefined>)[locale];
      if (value === false) page.v.set(locale, null);
      if (typeof value !== "string") continue;
      page.v.set(locale, parse(value, key, locale));
      c.v.add(locale);
      if (!literal) continue;
      const encoded = encodePath(value);
      let byValue = c.l.get(locale);
      if (!byValue) c.l.set(locale, (byValue = new Map()));
      byValue.set(encoded, key);
      add(c.o, encoded, key);
      add(c.s, encoded, locale);
    }
  }
  if (patterns) c.x = new Map();
  if (!entry) cache.set(p, (entry = []));
  entry[+emptyRest] = c;
  return c as never;
}

function add(map: Map<string, Set<string>>, key: string, value: string) {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(value);
}

/** A path as the matcher reads it: segments as written (wire bytes), and encoded. */
interface Split {
  /** the segments as written */
  r: string[];
  /** the segments encoded */
  e: string[];
  /** the encoded path, the literal tables' key */
  k: string;
}

/**
 * Leading slash required; duplicate slashes collapsed; one trailing slash ignored; root →
 * undefined; a malformed percent-escape (`%ZZ`, a lone `%`) → undefined: such a path is not
 * in the map (it passes through unmapped), in both grammars.
 */
function split(path: string): Split | undefined {
  if (path[0] !== "/") return undefined;
  const collapsed = path.includes("//") ? path.replace(/\/{2,}/g, "/") : path;
  const body = collapsed.slice(1, collapsed.length > 1 && collapsed.endsWith("/") ? -1 : undefined);
  if (!body) return undefined;
  const r = body.split("/");
  let e: string[];
  try {
    e = r.map((x) => encodeURIComponent(decodeURIComponent(x)));
  } catch {
    return undefined;
  }
  return { r, e, k: "/" + e.join("/") };
}

/** The captures of a URL against a template, or `undefined`. */
function match(t: Template, s: Split): Record<string, string | string[]> | undefined {
  if (typeof __DEV__ === "undefined" || __DEV__) routingWork.tests++;
  const k = t.f.length;
  const len = s.r.length;
  if (len < (t.t === 2 ? k + 1 : k) || (len > k && !t.t) || (len > k + 1 && t.t === 1)) return;
  // Null prototype: a parameter may be named `constructor` or `__proto__`.
  const captures: Record<string, string | string[]> = Object.create(null);
  for (let i = 0; i < k; i++) {
    const seg = t.f[i]!;
    if (typeof seg === "string") {
      if (seg !== s.e[i]) return;
    } else captures[seg.n] = s.r[i]!;
  }
  if (len > k) captures[t.n] = t.t === 1 ? s.r[k]! : s.r.slice(k);
  return captures;
}

/** The record of a page in a locale: its value, else its key; none where it is `false`. */
const recordOf = (page: Page, locale: string): Template | undefined => {
  const value = page.v.get(locale);
  return value === null ? undefined : value || page.k;
};

/** The ranked pattern list of a namespace (`""` the keys), built once. */
function patternsOf(c: Compiled, ns: string): Pattern[] {
  let list = c.x!.get(ns);
  if (!list) {
    list = [];
    for (const [k, page] of c.p) {
      const p = ns ? recordOf(page, ns) : page.k;
      if (p && !isLiteral(p)) list.push({ key: k, p, r: rankOf(p) });
    }
    list.sort((a, b) => compareRank(a.r, b.r));
    c.x!.set(ns, list);
  }
  return list;
}

/**
 * A browser's template: the fixed segments (an encoded literal, or `":" + name` for `[name]`;
 * an encoded literal never holds a `:`), then the tail and its name when there is one.
 */
export type TableTemplate = [fixed: string[], tail?: Tail, name?: string];
/**
 * A compiled map as JSON, for a browser that only looks things up (`@comvi/next`'s client
 * core): what {@link compilePathnames} reads from the map and the ranked lists it would build,
 * computed once at build time by the engine itself. Next's grammar.
 */
export interface BrowserTable {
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

const tableTemplate = (t: Template): TableTemplate => {
  const f = t.f.map((s) => (typeof s === "string" ? s : ":" + s.n));
  return t.t ? [f, t.t, t.n] : [f];
};

/**
 * The browser's table of a validated map (Next's grammar) for `locales`; `undefined` for no
 * map or an empty one. Build-time and server work: the client reads it as data.
 */
export function browserTable(
  p: PathnamesMap | undefined,
  locales: readonly string[],
): BrowserTable | undefined {
  const c = compilePathnames(p, false) as never as Compiled | undefined;
  if (!c) return undefined;
  const P: BrowserTable["P"] = {};
  for (const [key, page] of c.p) {
    const v: Record<string, TableTemplate | 0> = {};
    for (const [l, t] of page.v) v[l] = t === null ? 0 : tableTemplate(t);
    P[key] = [tableTemplate(page.k), v, (isLiteral(page.k) ? 1 : 0) | (page.x ? 2 : 0)];
  }
  const table: BrowserTable = { P, B: c.b };
  if (c.k.size) table.K = Object.fromEntries(c.k);
  if (c.l.size) table.V = Object.fromEntries([...c.l].map(([l, m]) => [l, Object.fromEntries(m)]));
  const O = [...c.o].filter(([, owners]) => owners.size === 1);
  if (O.length) table.O = Object.fromEntries(O.map(([value, owners]) => [value, [...owners][0]!]));
  if (c.x) {
    const keys = patternsOf(c, "").map((x) => x.key);
    const X: Record<string, string[]> = { "": keys };
    for (const l of locales) {
      const list = patternsOf(c, l).map((x) => x.key);
      if (list.join("\n") !== keys.join("\n")) X[l] = list;
    }
    table.X = X;
  }
  return table;
}

interface Hit {
  key: string;
  captures: Captures;
}

/**
 * The winner at a URL among one namespace's records (`""`: the keys), the highest-ranked
 * first; a literal record before every pattern.
 */
function winner(c: Compiled, ns: string, s: Split): Hit | undefined {
  let key: string | undefined;
  if (ns) {
    key = c.l.get(ns)?.get(s.k);
    const k = key === undefined ? c.k.get(s.k) : undefined;
    if (k !== undefined && !c.p.get(k)!.v.has(ns)) key = k;
  } else key = c.k.get(s.k);
  if (key !== undefined) return { key, captures: {} };
  if (c.x) {
    for (const { key, p } of patternsOf(c, ns)) {
      const captures = match(p, s);
      if (captures) return { key, captures };
    }
  }
}

/** A capture by own property only: a supplied `PageRef` may be a plain object, whose inherited names are not captures. */
const own = (captures: Captures, n: string) =>
  Object.prototype.hasOwnProperty.call(captures, n) ? captures[n] : undefined;

/** A template filled with captures: a concrete wire pathname. */
function fill(t: Template, captures: Captures): string {
  const out = t.f.map((s) => (typeof s === "string" ? s : (own(captures, s.n) as string)));
  const rest = t.t ? own(captures, t.n) : undefined;
  if (rest !== undefined) out.push(typeof rest === "string" ? rest : rest.join("/"));
  return "/" + out.join("/");
}

/** Prefix-less public pathname of the page in `locale`. `undefined` = disabled there. */
export function pathOf(c: CompiledPathnames, ref: PageRef, locale: string): string | undefined {
  const record = recordOf((c as never as Compiled).p.get(ref.key)!, locale);
  return record && fill(record, ref.captures);
}

/**
 * Is the page enabled in `locale`: not `false` there? A page outside i18n is (its key is
 * its record everywhere); an unknown key is not. Reselection asks {@link pathIn} instead,
 * which also leaves out a locale where the page's URL is another page's.
 */
export function enabledIn(c: CompiledPathnames, key: string, locale: string): boolean {
  const page = (c as never as Compiled).p.get(key);
  return !!page && page.v.get(locale) !== null;
}

/** Is the page `false`, outside i18n? Its one URL is its key, never prefixed. */
export function outsideI18n(c: CompiledPathnames, key: string): boolean {
  return !!(c as never as Compiled).p.get(key)?.x;
}

/**
 * THE page's URL in `locale` (prefix-less), or `undefined` when it has none there: only when
 * reading that URL in `locale` gives the SAME page and parameters. A page whose URL
 * in a locale belongs to another page (e.g. `/blog/[slug]` with slug `neu` → de
 * `/artikel/neu`, which is the `/news` page) has no URL in that locale: alternates omit it
 * and a switch to it is inert, as for a disabled page. Hreflang, canonical, switch links
 * and `formatUrl` all go through this. `undefined` where the page is `false`; a page
 * outside i18n has its key path in every locale ({@link outsideI18n}: never prefixed).
 */
export function pathIn(c: CompiledPathnames, ref: PageRef, locale: string): string | undefined {
  const path = pathOf(c, ref, locale);
  const r = path && resolvePath(c, path, locale);
  return r &&
    r.key === ref.key &&
    (r.t === 2 || (r.t === 0 && canonicalOf(c, r) === canonicalOf(c, ref)))
    ? path
    : undefined;
}

/** The canonical concrete pathname: the key with captures filled in. */
export function canonicalOf(c: CompiledPathnames, ref: PageRef): string {
  return fill((c as never as Compiled).p.get(ref.key)!.k, ref.captures);
}

/**
 * An incoming URL: DECODED in locale `locale`, then moved to the fixed point in the RENDER locale `render`, the
 * locale the response is for (default: `locale`). The two differ when the app's own
 * detector overrides the prefix: `/de/…` read in German, answered in French. The result
 * is the identity whose `render` URL needs no further redirect, so an adapter redirects
 * once, to `pathOf(result, render)`. `path` is a pathname without the locale prefix.
 *
 * `unprefixed`: `U`, the locales that share one unprefixed route table (all under
 * `never`), the same list `validatePathnames` got as `opts.unprefixed`. The core decides
 * with it: when `locale` is one of them, its answers live on that one table, so the
 * lookup order is that locale's records, the keys it displaces, the records of the other
 * locales of `U` (another locale's template included), and the unique foreign literal.
 * This holds for a request WITH a recognized locale prefix too (under `never` the prefix
 * only selects the locale the rest is read in and is removed from the public URL). A
 * locale with a distinct prefixed table skips the foreign-template step.
 */
export function resolvePath(
  cp: CompiledPathnames,
  path: string,
  locale: string,
  unprefixed?: readonly string[],
  render: string = locale,
): Resolved {
  const c = cp as never as Compiled;
  const s = split(path);
  if (!s) return; // 0: the root (and a path without a leading slash) is never in the map
  let via: 1 | 2 | 3 = 1;
  // 1, 2: the locale's own records; 3: a key the locale displaces (any key that still
  // matches here is displaced: an undisplaced one is the locale's record and won above).
  let hit = winner(c, locale, s) || ((via = 2), winner(c, "", s));
  // 4: another locale's record on the shared unprefixed table. The first locale's winner is
  // the page: no rank comparison across locales is needed, because `unprefixed_overlap`
  // lets two pages of two locales of `U` meet only where the higher-ranked one has the
  // same record in both, so that locale's own winner there is the same page.
  if (!hit && unprefixed && unprefixed.includes(locale)) {
    via = 3;
    for (const other of unprefixed) if (other !== locale && (hit = winner(c, other, s))) break;
  }
  // 5: another locale's literal value, of exactly one page. 6: a path the decode locale
  // does not know is decoded in the render locale (the answer's own table).
  if (!hit) {
    const owners = c.o.get(s.k);
    if (!owners || owners.size !== 1)
      return render !== locale ? resolvePath(cp, path, render, unprefixed) : undefined;
    hit = { key: [...owners][0]!, captures: {} };
    via = 3;
  }
  // The fixed point in the render locale: the canonical owner among the keys, then
  // the public winner among `render`'s records, until neither changes. A literal page is
  // its own. The public winner is known already only for the decode locale's own record.
  // A page `false` in `render`, or outside i18n, has no public record: the walk stops there.
  let known = via === 1 && render === locale;
  for (let n = c.b; ;) {
    if (isLiteral(c.p.get(hit.key)!.k)) break;
    if (n-- === 0) {
      if (typeof __DEV__ === "undefined" || __DEV__) routingWork.capped++;
      break;
    }
    // (A root canonical or public path cannot come from a validated map; it ends the walk.)
    const canonical = split(canonicalOf(cp, hit));
    const owner = canonical && winner(c, "", canonical);
    if (owner && owner.key !== hit.key) {
      hit = owner;
      via = 2;
      known = false;
    }
    if (known || c.p.get(hit.key)!.x) break;
    const path = pathOf(cp, hit, render);
    if (!path) break;
    const localized = split(path);
    const pub = localized && winner(c, render, localized);
    if (!pub || pub.key === hit.key) break;
    hit = pub;
    via = 2;
    known = true;
  }
  const page = c.p.get(hit.key)!;
  return page.x
    ? { t: 2, key: hit.key, captures: hit.captures }
    : page.v.get(render) === null
      ? { t: 1, key: hit.key, captures: hit.captures }
      : { t: 0, key: hit.key, captures: hit.captures, via };
}

/** An href the app wrote: the keys first, then a literal value of any locale if exactly one page has it. */
export function resolveHref(cp: CompiledPathnames, path: string): PageRef | undefined {
  const c = cp as never as Compiled;
  const s = split(path);
  if (!s) return;
  const hit = winner(c, "", s);
  if (hit) return { key: hit.key, captures: hit.captures };
  const owners = c.o.get(s.k);
  return owners && owners.size === 1 ? { key: [...owners][0]!, captures: {} } : undefined;
}

/**
 * The one locale whose record a locale-free path is under `never`, among `among` (the request
 * domain's locales; absent: every locale): `undefined` for a path a key matches, one two of
 * them share, or a path off the map.
 */
export function slugLocale(
  cp: CompiledPathnames,
  path: string,
  among?: readonly string[],
): string | undefined {
  const c = cp as never as Compiled;
  const s = split(path);
  if (!s || winner(c, "", s)) return;
  const found = new Set<string>();
  for (const l of c.s.get(s.k) || []) if (!among || among.includes(l)) found.add(l);
  // Each locale's list once: at most (locales + 1) × patterns tests.
  if (c.x)
    for (const l of c.v)
      if ((!among || among.includes(l)) && !found.has(l) && winner(c, l, s)) found.add(l);
  return found.size === 1 ? [...found][0] : undefined;
}

const trailing = (path: string) => (path.length > 1 && path.endsWith("/") ? "/" : "");

/**
 * The canonical concrete path of a locale-free path read in `locale` (with `unprefixed`, the
 * shared unprefixed table's other locales too, as `resolvePath` reads them); off the map, or a
 * page outside i18n: `path`. Trailing slash kept. A page `false` in `locale` (`t: 1`) IS that
 * page: its canonical path, which is what `usePathname()` shows (the response is a 404).
 */
export function toCanonical(
  c: CompiledPathnames | undefined,
  path: string,
  locale: string,
  unprefixed?: readonly string[],
): string {
  const r = c && resolvePath(c, path, locale, unprefixed);
  return r && r.t !== 2 ? canonicalOf(c!, r) + trailing(path) : path;
}

// ---------------------------------------------------------------------------
// Values the app supplies (translated parameter values): DECODED parameter
// values, encoded once per segment into wire captures. Not in the middleware.
// ---------------------------------------------------------------------------

/** Parameter values as the app writes them: decoded; a list for a catch-all. */
export type ParamValues = Readonly<Record<string, string | readonly string[] | undefined>>;
/** Translated parameter values per locale: `{ de: { slug: "hallo" } }`. */
export type LocaleParams<L extends string = string> = Readonly<Partial<Record<L, ParamValues>>>;

/** Own properties only: params may come from JSON (`__proto__`) or name `constructor`. */
const has = (o: object, n: string) => Object.prototype.hasOwnProperty.call(o, n);

/**
 * Encode `params` into `out` for the page `key`: every parameter of the key (`all`), or only
 * those `params` names (an override). Absent, `undefined`, `""` and `[]` are no value: an
 * error for `[name]` and a one-or-more catch-all (`param_missing`), absent for an optional
 * tail. Each value, and each element of a catch-all, is one segment: `encodeURIComponent`
 * once (`/` → `%2F`, `%` → `%25`); `.`, `..`, an empty element or a hole of a sparse list, and
 * a lone surrogate (no URL carries it) throw (`param_value`), a list for `[name]`, a string
 * for a catch-all or a non-string throw (`param_kind`). No `params` at all is no value for
 * each parameter.
 */
function encodeInto(
  c: Compiled,
  key: string,
  params: object,
  out: Record<string, string | readonly string[]>,
  all: boolean,
): void {
  const t = c.p.get(key)!.k;
  // no params at all (an href without them): every required parameter is missing
  if (params == null) params = {};
  const fail = (
    code: "param_missing" | "param_value" | "param_kind" | "param_unknown",
    detail: string,
  ) => routingError(c.e ? "@comvi/nuxt" : "@comvi/next", code, '`pathname` "' + key + '"', detail);
  // [name, kind]: 0 `[name]`, then the tail's: 1 `[[name]]`, 2 one or more, 3 zero or more
  const names: [string, Tail][] = t.f.flatMap((s) => (typeof s === "string" ? [] : [[s.n, 0]]));
  if (t.t) names.push([t.n, t.t]);
  // An override (translated values) names only the key's parameters: a misspelt name
  // would leave the untranslated value in hreflang without a word. A template's `params`
  // may carry more (`useParams()` has `locale`): ignored.
  if (!all)
    for (const n in params)
      if (has(params, n) && !names.some(([m]) => m === n))
        throw fail(
          "param_unknown",
          typeof __DEV__ === "undefined" || __DEV__
            ? ' ("' +
                n +
                '"; its parameters: ' +
                (names.map(([m]) => '"' + m + '"').join(", ") || "none") +
                ")"
            : "",
        );
  for (const [n, kind] of names) {
    // in an override, `undefined` keeps the current value
    const given = has(params, n) && (params as Record<string, unknown>)[n] !== undefined;
    if (!all && !given) continue;
    const v = has(params, n) ? (params as Record<string, unknown>)[n] : undefined;
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) {
      if (!(kind & 1)) {
        let at = "";
        if (typeof __DEV__ === "undefined" || __DEV__) {
          at = ' "' + n + '"';
        }
        throw fail("param_missing", at);
      }
      delete out[n];
      continue;
    }
    const list = kind > 1;
    // a hole of a sparse list is an empty element: `[, "a"]` is never `/docs//a`
    const parts: unknown[] = Array.isArray(v)
      ? Array.from(v, (x) => (x === undefined ? "" : x))
      : [v];
    if (Array.isArray(v) !== list || parts.some((x) => typeof x !== "string"))
      throw fail("param_kind", typeof __DEV__ === "undefined" || __DEV__ ? ' ("' + n + '")' : "");
    const bad = parts.find((x) => x === "" || x === "." || x === "..");
    if (bad !== undefined)
      throw fail(
        "param_value",
        typeof __DEV__ === "undefined" || __DEV__
          ? ' ("' + n + '": ' + JSON.stringify(list ? parts : bad) + ")"
          : "",
      );
    let encoded: string[];
    try {
      encoded = (parts as string[]).map(encodeURIComponent);
    } catch {
      // a lone surrogate: no URL carries it
      let at = "";
      if (typeof __DEV__ === "undefined" || __DEV__) {
        at = ' ("' + n + '": ' + JSON.stringify(list ? parts : v) + ")";
      }
      throw fail("param_value", at);
    }
    out[n] = list ? encoded : encoded[0]!;
  }
}

/**
 * The wire captures of page `key` from decoded `params` (an object href's `params`, Nuxt's
 * `route.params`): every parameter of the key, encoded once per segment (rules at
 * `encodeInto`). Names the key does not have are ignored (a template href's `params` may be
 * `useParams()`, which carries `locale`). A null-prototype object.
 */
export function encodeCaptures(c: CompiledPathnames, key: string, params: ParamValues): Captures {
  const out: Record<string, string | readonly string[]> = Object.create(null);
  encodeInto(c as never as Compiled, key, params, out, true);
  return out;
}

/**
 * A template href: `pathname` with brackets names the page by its KEY, `params` fill
 * it ({@link encodeCaptures}). A bracketed pathname that is not a key throws
 * `href_template` (an app without `pathnames` has no keys: the adapter throws the same
 * code). Its URL is {@link pageUrl}, which may be `""`.
 */
export function templateRef(c: CompiledPathnames, pathname: string, params: ParamValues): PageRef {
  const cc = c as never as Compiled;
  if (!cc.p.has(pathname))
    throw routingError(
      cc.e ? "@comvi/nuxt" : "@comvi/next",
      "href_template",
      '`pathname` "' + pathname + '"',
    );
  return { key: pathname, captures: encodeCaptures(c, pathname, params) };
}

/**
 * The identity whose URL in `locale` uses the translated values: `ref`'s captures,
 * overridden by name with `values[locale]` (decoded, encoded once; the errors of
 * {@link encodeCaptures}); a parameter the locale does not give, or gives as `undefined`,
 * keeps its value; a name the page's key does not have throws `param_unknown`. The
 * middleware never reads values: it neither knows nor redirects to a translated slug.
 */
export function localizedRef(
  c: CompiledPathnames,
  ref: PageRef,
  values: LocaleParams | undefined,
  locale: string,
): PageRef {
  const own = values && has(values, locale) ? values[locale] : undefined;
  if (!own) return ref;
  const captures: Record<string, string | readonly string[]> = Object.create(null);
  for (const n in ref.captures) if (has(ref.captures, n)) captures[n] = ref.captures[n]!;
  encodeInto(c as never as Compiled, ref.key, own, captures, false);
  return { key: ref.key, captures };
}

/**
 * The translated values the page `ref` can use: `values` without the locales whose own values
 * {@link localizedRef} rejects (a missing, empty, `.`/`..`, wrongly shaped value or a name the
 * page's key does not have), and those locales in `bad`. Never throws: the filter of every
 * reader that runs where nobody wrote the values (a cookie rule, a switch link).
 */
export function usableValues(
  c: CompiledPathnames,
  ref: PageRef,
  values: LocaleParams | undefined,
): { values?: LocaleParams; bad: Set<string> } {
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
