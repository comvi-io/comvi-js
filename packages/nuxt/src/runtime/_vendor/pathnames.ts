// GENERATED from packages/locale-routing/src/pathnames.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/**
 * Locale-specific slug overrides per canonical path,
 * e.g. `{ "/about": { de: "/ueber-uns" } }`.
 */
export type PathnamesMap = Record<string, Record<string, string | false | undefined> | false>;

// ---------------------------------------------------------------------------
// `pathnames`: one compiled form per map object (2.2–2.4 of the routing contract).
//
// The map is written in readable text (`/über-uns`) and validated by
// `validatePathnames`. Every comparison runs on ONE encoded form: each segment
// decoded (when it decodes) and re-encoded with `encodeURIComponent`, so the
// readable config, the percent-encoded request path and a hand-encoded href all
// meet. Generated map values are emitted in that encoded form.
//
// Compiled once per map object into lookup tables, so a call does no pass over
// the map: `compileCount` counts compilations for the work-counting tests.
// ---------------------------------------------------------------------------

/** One segment in the comparison form; a malformed `%` sequence stays as written. */
export const encodeSegment = (segment: string): string => {
  try {
    return encodeURIComponent(decodeURIComponent(segment));
  } catch {
    return segment;
  }
};

/** A path in the one encoded form every `pathnames` comparison uses. */
export const encodePath = (path: string): string => path.split("/").map(encodeSegment).join("/");

/**
 * A template's tail: 0 none, 1 `[[name]]` (zero or one segment), 2 `[...name]` (one or
 * more), 3 `[...name]` under `emptyRest` and 4 `[[...name]]` (zero or more).
 */
export type Tail = 0 | 1 | 2 | 3 | 4;

/**
 * A key or a value of `pathnames`, parsed (design note A.1). `f`: the fixed segments, a
 * literal in the encoded form or `{ n }` for `[n]`; `t` and `n`: the tail and its name.
 * At most one tail and it is last, so a URL parses against a template in one way only.
 */
export interface Template {
  readonly f: readonly (string | { readonly n: string })[];
  readonly t: Tail;
  readonly n: string;
}

/**
 * THE template parser, shared by validation and compilation (H4). A grammar violation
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
    if (t) return ["optional_not_last", ` ("${segment}" follows the variable-length segment)`];
    if (!/[[\]]/.test(segment)) {
      f.push(encodeSegment(segment));
      continue;
    }
    const m = /^\[(\[)?(\.{3})?(\w+)\](\])?$/.exec(segment);
    const bad = !m
      ? "a parameter is a whole segment: `[name]`, `[...name]`, " +
        (emptyRest ? "`[[name]]`" : "`[[...name]]`")
      : !m[1] !== !m[4]
        ? "unbalanced brackets"
        : names.includes(m[3]!)
          ? "a parameter name is used twice"
          : m[1] && (m[2] ? emptyRest : !emptyRest)
            ? (m[2] ? "`[[...name]]` is Next's" : "`[[name]]` is Nuxt's") +
              " grammar; this adapter does not have it"
            : "";
    if (bad) return ["segment", ` ("${segment}": ${bad})`];
    names.push(m![3]!);
    if (!m![1] && !m![2]) f.push({ n: m![3]! });
    else {
      t = m![1] ? (m![2] ? 4 : 1) : emptyRest ? 3 : 2;
      n = m![3]!;
    }
  }
  return { f, t, n };
}

/**
 * The sort key of design note B.1: per fixed segment literal 4, `[name]` 3; then the tail,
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

/**
 * A path as the map compares it: duplicate slashes collapsed, a single trailing
 * slash split off (re-attached to the result by the caller), encoded.
 */
const pathKey = (path: string): { key: string; slash: string } => {
  const collapsed = path.includes("//") ? path.replace(/\/{2,}/g, "/") : path;
  const slash = collapsed.length > 1 && collapsed.endsWith("/") ? "/" : "";
  return { key: encodePath(slash ? collapsed.slice(0, -1) : collapsed), slash };
};

interface CompiledPathnames {
  /** encoded key → key as written */
  keys: Map<string, string>;
  /** locale → encoded value → key */
  values: Map<string, Map<string, string>>;
  /** key → locale → encoded value */
  out: Map<string, Map<string, string>>;
  /** encoded value → the keys of the pages and the locales that have it */
  owners: Map<string, { pages: Set<string>; locales: Set<string> }>;
}

const compiled = new WeakMap<object, CompiledPathnames>();
/** How many maps have been compiled: work counting, not timing (routing contract §6). */
export const compileCount = { value: 0 };

function compilePathnames(pathnames: PathnamesMap): CompiledPathnames {
  let c = compiled.get(pathnames);
  if (c) return c;
  compileCount.value++;
  c = { keys: new Map(), values: new Map(), out: new Map(), owners: new Map() };
  for (const key in pathnames) {
    const byLocale = pathnames[key];
    c.keys.set(pathKey(key).key, key);
    const out = new Map<string, string>();
    c.out.set(key, out);
    if (!byLocale) continue;
    for (const locale in byLocale) {
      const value = byLocale[locale];
      if (typeof value !== "string") continue;
      const encoded = pathKey(value).key;
      out.set(locale, encoded);
      let byValue = c.values.get(locale);
      if (!byValue) c.values.set(locale, (byValue = new Map()));
      byValue.set(encoded, key);
      let owner = c.owners.get(encoded);
      if (!owner) c.owners.set(encoded, (owner = { pages: new Set(), locales: new Set() }));
      owner.pages.add(key);
      owner.locales.add(locale);
    }
  }
  compiled.set(pathnames, c);
  return c;
}

/**
 * The canonical path (the page's key) a locale-free path names in `locale`, by the
 * table of routing contract 2.4, in order:
 *
 * 1. `locale`'s own value of a page → that page;
 * 2. a page's key (whether `locale` has another value, or none) → that page;
 * 3. another locale's value of exactly ONE page → that page;
 * 4. nothing → `undefined`: the path is off the map and goes as it is.
 *
 * A trailing slash the input carried is kept on the result. Row 1 before row 2
 * is what fixes the 0.7 bug where `/fr/info` resolved to the page whose `de`
 * value is `/info`.
 */
export function resolvePathname(
  path: string,
  locale: string,
  pathnames: PathnamesMap,
): string | undefined {
  const c = compilePathnames(pathnames);
  const { key, slash } = pathKey(path);
  const page =
    c.values.get(locale)?.get(key) ??
    c.keys.get(key) ??
    (c.owners.get(key)?.pages.size === 1 ? [...c.owners.get(key)!.pages][0] : undefined);
  return page === undefined ? undefined : page === "/" ? page : page + slash;
}

/**
 * The one locale whose value a locale-free path is under `localePrefix: "never"`:
 * `undefined` for a page's key, a value two locales share, or a path off the map.
 */
export function slugLocale(path: string, pathnames: PathnamesMap): string | undefined {
  const c = compilePathnames(pathnames);
  const { key } = pathKey(path);
  if (c.keys.has(key)) return undefined;
  const locales = c.owners.get(key)?.locales;
  return locales?.size === 1 ? [...locales][0] : undefined;
}

/**
 * Look up one canonical path in the `pathnames` map: its encoded value for
 * `locale`, or `undefined`. A cosmetic-slash variant (`"/about/"`, `"//about"`)
 * finds `"/about"`'s value, and a trailing slash the input carried survives.
 * The lookup key never gains a LEADING slash — `"about"` is not `"/about"`.
 */
export function lookupPathname(
  path: string,
  locale: string,
  pathnames: PathnamesMap,
): string | undefined {
  const c = compilePathnames(pathnames);
  const { key, slash } = pathKey(path);
  const page = c.keys.get(key);
  const mapped = page === undefined ? undefined : c.out.get(page)!.get(locale);
  return mapped === undefined ? undefined : mapped + slash;
}
