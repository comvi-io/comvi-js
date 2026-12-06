/**
 * The oracle of the client's routing core (`src/routing/core.ts`, B1): per category, generated
 * maps, routings and paths, every function the browser runs asked of the core and of the shared
 * engine (`@comvi/locale-routing`), the answers (an error by its message) required equal.
 * Each category also asserts what its cases reached (results `t` 0/1/2, `via` 1/2/3, errors,
 * URLs and no URL), so a generator that stopped producing a case shows up red, not green.
 * Seeded generation: the same cases on every run.
 */
import { describe, expect, it } from "vitest";
import * as E from "@comvi/locale-routing";
import * as C from "../src/routing/core";

type Map_ = Record<string, Record<string, string | false> | false>;
type Mode = "always" | "as-needed" | "never" | "prefix-and-default";
type Shape = {
  defaultLocale: string;
  localePrefix: Mode;
  locales: readonly string[];
  trailingSlash?: boolean;
  localePrefixes?: Record<string, string>;
};
type Dest = { d: string; o?: string };

const LOCALES = ["en", "de", "fr"] as const;
const MODES: Mode[] = ["always", "as-needed", "never", "prefix-and-default"];

/** mulberry32: the same sequence on every run */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const run = (f: () => unknown): unknown => {
  try {
    return f();
  } catch (error) {
    return "throw:" + (error as { code?: string }).code + ":" + (error as Error).message;
  }
};

/** What a category's cases reached. */
type Reach = Set<string>;

const VOCAB = [
  "about",
  "ueber-uns",
  "a-propos",
  "blog",
  "artikel",
  "de",
  "fr",
  "b",
  "c",
  "%C3%BC",
  "ü",
];

function paths(random: () => number, map: Map_, n: number): string[] {
  const out = new Set<string>(["/", "//about", "/%ZZ", "/about/", "/blog/x/", "/de/about"]);
  // every key and value, filled with vocabulary
  const fillT = (t: string) =>
    t
      .replace(/\[\[\.\.\.\w+\]\]/g, () => (random() < 0.3 ? "" : "x/y"))
      .replace(/\[\.\.\.\w+\]/g, () => (random() < 0.5 ? "x" : "x/b/c"))
      .replace(/\[\w+\]/g, () => VOCAB[Math.floor(random() * VOCAB.length)]!)
      .replace(/\/$/, "") || "/";
  for (const key of Object.keys(map)) {
    out.add(fillT(key));
    const v = map[key];
    if (v) for (const l in v) if (typeof v[l] === "string") out.add(fillT(v[l] as string));
  }
  for (let i = 0; i < n; i++) {
    const len = 1 + Math.floor(random() * 4);
    let p = "";
    for (let j = 0; j < len; j++) p += "/" + VOCAB[Math.floor(random() * VOCAB.length)];
    if (random() < 0.15) p += "/";
    out.add(p);
  }
  return [...out];
}

/** The maps' parameter values: some valid, some each `param_*` error. */
const VALUES: (E.LocaleParams | undefined)[] = [
  undefined,
  { de: { x: "hallo" }, fr: { x: "salut" } },
  { de: { r: ["a", "b"] }, fr: { r: [] } },
  { de: { x: "" } },
  { de: { x: ".." } },
  { de: { r: "a" } },
  { fr: { nope: "x" } },
  { de: { x: "\ud800" } },
];

const PARAMS: Record<string, unknown>[] = [
  {},
  { x: "a", y: "b", r: ["c", "d"] },
  { x: "a b/c", r: ["%", "é"] },
  { x: ["a"] },
  { r: [] },
  { x: "a", y: "b", r: "c" },
  { x: ".", y: "b" },
  { x: "a", y: "b", r: Object.assign(new Array<string>(2), { 1: "c" }) }, // a hole
];

/** Compare the core with the engine over one map and its routings; `reach` collects what was hit. */
function compare(map: Map_, shapes: Shape[], random: () => number, reach: Reach) {
  const e = E.compilePathnames(map as E.PathnamesMap, false)!;
  const c = C.tableOf(map)!;
  expect(!!c).toBe(!!e);
  if (!e) return;
  const ps = paths(random, map, 16);
  const outE: unknown[] = [];
  const outC: unknown[] = [];
  const both = (fe: () => unknown, fc: () => unknown) => {
    const a = run(fe);
    const b = run(fc);
    outE.push(a);
    outC.push(b);
    if (typeof a === "string" && a.startsWith("throw:")) reach.add("error:" + a.split(":")[1]);
    else if (a === "") reach.add("url:none");
    else if (typeof a === "string") reach.add("url");
    return a;
  };
  const refs: E.PageRef[] = [];
  for (const s of shapes) {
    const unprefixed = E.unprefixedLocales(s.localePrefix, s.locales);
    for (const p of ps) {
      for (const l of s.locales)
        for (const u of [undefined, unprefixed]) {
          const r = both(
            () => E.resolvePath(e, p, l, u),
            () => C.resolvePath(c, p, l, u),
          ) as E.Resolved;
          if (r && typeof r === "object") {
            reach.add("t" + r.t + (r.t === 0 ? "via" + r.via : ""));
            refs.push({ key: r.key, captures: r.captures });
          }
        }
      both(
        () => E.resolveHref(e, p),
        () => C.resolveHref(c, p),
      );
      for (const l of s.locales)
        both(
          () => E.toCanonical(e, p, l),
          () => C.toCanonical(c, p, l),
        );
    }
    for (const key of Object.keys(map))
      for (const params of PARAMS) {
        const r = both(
          () => E.templateRef(e, key, params as E.ParamValues),
          () => C.templateRef(c, key, params as C.ParamValues),
        );
        if (r && typeof r === "object") refs.push(r as E.PageRef);
      }
    both(
      () => E.templateRef(e, "/not/[a]/key", {}),
      () => C.templateRef(c, "/not/[a]/key", {}),
    );
  }
  // URLs: a sample of the identities, every operation, destination, slash and value set
  const sample = refs.filter(() => random() < 0.25).slice(0, 24);
  for (const s of shapes) {
    const dests: (Dest | undefined)[] = [
      undefined,
      { d: s.defaultLocale },
      { d: "de" },
      { d: "fr", o: "https://fr.example.test/base" },
    ];
    for (const ref of sample)
      for (const l of s.locales)
        for (const op of [0, 1, 2] as const)
          for (const dest of dests)
            for (const values of VALUES.filter(() => random() < 0.3)) {
              const o = { op, dest, values, slash: random() < 0.3 };
              both(
                () => E.pageUrl(e, s, ref, l, o),
                () => C.pageUrl(c, s, ref, l, o),
              );
            }
    for (const ref of sample) {
      for (const values of VALUES)
        both(
          () => E.usableValues(e, ref, values),
          () => C.usableValues(c, ref, values),
        );
      for (const l of s.locales)
        for (const values of VALUES)
          both(
            () => E.localizedRef(e, ref, values, l),
            () => C.localizedRef(c, ref, values, l),
          );
      const prev = sample[Math.floor(random() * sample.length)]!;
      const destOf =
        random() < 0.5 ? undefined : (l: string): Dest => ({ d: l === "fr" ? "fr" : "en" });
      for (const shown of s.locales)
        for (const cookie of [undefined, "en", "de", "fr", "xx"])
          for (const previous of [undefined, { ref: prev, locale: "de" }, { ref, locale: "fr" }])
            both(
              () => E.recordsLocale(e, s, ref, shown, cookie, previous, destOf),
              () => C.recordsLocale(c, s, ref, shown, cookie, previous, destOf),
            );
    }
    for (const p of ps.filter(() => random() < 0.5))
      for (const suffix of ["", "?q=1#h", "#h"])
        for (const l of s.locales)
          for (const op of [0, 1, 2] as const) {
            const values = VALUES[Math.floor(random() * VALUES.length)];
            const dest = dests[Math.floor(random() * dests.length)];
            const o = { op, dest, values };
            both(
              () => E.formatUrl(e, s, p + suffix, l, o),
              () => C.formatUrl(c, s, p + suffix, l, o),
            );
          }
  }
  expect(outC).toEqual(outE);
  expect(outE.length).toBeGreaterThan(0);
}

function shapes(over: Partial<Shape>, modes: Mode[] = MODES): Shape[] {
  return modes.flatMap((localePrefix) =>
    [undefined, true, false].map((trailingSlash) => ({
      defaultLocale: "en",
      locales: LOCALES,
      localePrefix,
      trailingSlash,
      ...over,
    })),
  );
}

function check(maps: Map_[], s: Shape[], seed: number, expected: string[]) {
  const random = rng(seed);
  const reach: Reach = new Set();
  for (const map of maps) {
    // the core reads only validated maps, as the engine does
    E.validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false });
    compare(map, s, random, reach);
  }
  for (const r of expected) expect([...reach]).toContain(r);
}

/** Random valid maps from a vocabulary: keys, per-locale values and `false`s. */
function randomMaps(seed: number, n: number, unprefixed?: readonly string[]): Map_[] {
  const random = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const out: Map_[] = [];
  for (let tries = 0; out.length < n && tries < n * 200; tries++) {
    const map: Map_ = {};
    const pages = 2 + Math.floor(random() * 5);
    for (let i = 0; i < pages; i++) {
      const params = random() < 0.6;
      const segs = (lit: readonly string[]) => {
        const len = 1 + Math.floor(random() * 2);
        const s: string[] = [];
        for (let j = 0; j < len; j++) s.push(params && random() < 0.4 ? "[x]" : pick(lit));
        const tail = params ? pick(["", "", "[...r]", "[[...r]]"]) : "";
        return "/" + [...new Set(s)].join("/") + (tail ? "/" + tail : "");
      };
      const key = segs(["about", "blog", "b", "c", "docs"]);
      if (random() < 0.1) {
        map[key] = false;
        continue;
      }
      const byLocale: Record<string, string | false> = {};
      for (const l of LOCALES) {
        const roll = random();
        if (roll < 0.15) byLocale[l] = false;
        else if (roll < 0.6) {
          // same parameters as the key, other literals
          // the key's shape, literal segments renamed
          const lits =
            l === "de" ? ["ueber-uns", "artikel", "b", "about"] : ["a-propos", "c", "blog"];
          byLocale[l] = key
            .split("/")
            .map((seg) => (!seg || seg[0] === "[" || random() < 0.4 ? seg : pick(lits)))
            .join("/");
        }
      }
      map[key] = byLocale;
    }
    try {
      E.validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false, unprefixed });
      out.push(map);
    } catch {
      // not a valid map: the engine never sees it either
    }
  }
  return out;
}

describe("the routing core answers as the engine", () => {
  it("prefix modes (always, as-needed, never, prefix-and-default) × trailingSlash", () => {
    check(
      [
        { "/about": { de: "/ueber-uns", fr: "/a-propos" }, "/blog/[x]": { de: "/artikel/[x]" } },
        ...randomMaps(1, 6),
      ],
      shapes({}),
      11,
      ["t0via1", "t0via2", "url", "url:none"],
    );
  }, 120_000);

  it("custom prefixes", () => {
    check(
      [
        {
          "/about": { de: "/ueber-uns", fr: false },
          "/[x]/help": {},
          "/blog/[...r]": { fr: "/blog-fr/[...r]" },
        },
        ...randomMaps(6, 4),
      ],
      shapes({ localePrefixes: { de: "/deutsch", fr: "/fr-fr" } }),
      12,
      ["t0via1", "url", "url:none"],
    );
  }, 120_000);

  it("prefix-and-default: both URLs of the default", () => {
    check(
      [
        { "/about": { de: "/ueber-uns" }, "/p/[x]": { de: "/s/[x]" }, "/x": false },
        ...randomMaps(2, 4),
      ],
      shapes({}, ["prefix-and-default"]),
      13,
      ["t0via1", "t2", "url"],
    );
  }, 120_000);

  it("[x], [...x], [[...x]]: ranks, captures and the tails", () => {
    check(
      [
        {
          "/docs/[...r]": { de: "/doku/[...r]" },
          "/docs/[x]": {},
          "/docs/intro": {},
          "/opt/[[...r]]": { fr: "/opt-fr/[[...r]]" },
          "/[x]/[y]": {},
          "/b/[x]/c": { de: "/bb/[x]/cc" },
        },
        ...randomMaps(3, 8),
      ],
      shapes({}),
      14,
      [
        "t0via1",
        "t0via2",
        "error:param_missing",
        "error:param_kind",
        "error:param_value",
        "error:href_template",
      ],
    );
  }, 120_000);

  it("displaced keys: a key that is another page's value in a locale", () => {
    check(
      [
        { "/about": { de: "/ueber-uns" }, "/c/[x]": { de: "/about/[x]" } },
        { "/a": { de: "/b" }, "/c/[x]": { fr: "/a/[x]" }, "/[x]": {} },
        { "/blog/[x]": { de: "/artikel/[x]" }, "/news": { de: "/artikel/neu" } },
      ],
      shapes({}),
      15,
      ["t0via1", "t0via2", "t0via3", "url:none"],
    );
  }, 120_000);

  it("`false` pages (outside i18n) and `false` locales", () => {
    check(
      [
        { "/legal": false, "/about": { de: false, fr: "/a-propos" }, "/blog/[x]": { fr: false } },
        ...randomMaps(4, 6),
      ],
      shapes({}),
      16,
      ["t1", "t2", "url", "url:none", "error:param_unknown"],
    );
  }, 120_000);

  it("domains: destinations, the basePath in `o`, the shared unprefixed table", () => {
    const unprefixed = ["en", "de", "fr"];
    check(
      [
        { "/about": { de: "/ueber-uns", fr: "/a-propos" }, "/p/[x]": { fr: "/q/[x]" } },
        ...randomMaps(5, 6, unprefixed),
      ],
      shapes({}, ["never", "as-needed"]),
      17,
      ["t0via1", "t0via3", "url"],
    );
  }, 120_000);
});

describe("the core reads a map once per map object", () => {
  it("a second call on the same map reads nothing again; another object is read once", () => {
    const map = { "/about": { de: "/ueber-uns" }, "/p/[x]": {} };
    const before = C.reads.n;
    const t = C.tableOf(map);
    expect(C.tableOf(map)).toBe(t);
    C.resolvePath(t!, "/p/a", "de");
    expect(C.reads.n).toBe(before + 1);
    C.tableOf({ ...map });
    expect(C.reads.n).toBe(before + 2);
    expect(C.tableOf({})).toBeUndefined();
    expect(C.tableOf(undefined)).toBeUndefined();
    expect(C.reads.n).toBe(before + 2);
  });
});
