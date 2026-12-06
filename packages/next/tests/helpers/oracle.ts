/**
 * The oracle of the browser's routing core and its href contract (`tests/core-oracle.test.ts`,
 * `tests/prod/core-oracle.test.ts`): generated maps, routings and inputs, each function the
 * browser runs asked of the core (on the engine's own `browserTable`) and of the shared engine
 * (`@comvi/locale-routing`), the answers (an error by its code and message) required equal.
 * Seeded generation: the same cases on every run.
 */
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import * as E from "@comvi/locale-routing";
import * as C from "../../src/routing/core";
import { switchLocalePath } from "../../src/routing/switch";
import { linkHref, pathWithoutLocale, urlOf } from "../../src/routing/utils";
import type { Routing } from "../../src/routing/types";

export type Map_ = Record<string, Record<string, string | false> | false>;
export type Mode = "always" | "as-needed" | "never" | "prefix-and-default";
export type Shape = {
  defaultLocale: string;
  localePrefix: Mode;
  locales: readonly string[];
  trailingSlash?: boolean;
  localePrefixes?: Record<string, string>;
};
type Dest = { d: string; o?: string; m?: Mode };
type DestOf = (locale: string, op?: number) => Dest;
/**
 * Per-domain prefix modes (`Dest.m`, a domain's own `localePrefix`): given, every comparison
 * also runs destinations that carry a mode, and `bug` (the seeded bug of the oracle's own
 * check) changes the destination the CORE sees, as a browser that lost or ignored the mode.
 */
export type Modes = { bug?: (dest: Dest) => Dest };
/** The destinations with a mode: this host and another, in every mode. */
const modeDests = (s: { defaultLocale: string }): Dest[] =>
  MODES.flatMap((m) => [
    { d: s.defaultLocale, m },
    { d: "de", m },
    { d: "fr", o: "https://fr.example.test/base", m },
  ]);
/** Destination functions with modes: a domain per locale group, each in its own mode. */
const modeDestOfs: DestOf[] = [
  (l) =>
    l === "fr" ? { d: "fr", o: "https://fr.example.test", m: "never" } : { d: "en", m: "always" },
  (l) =>
    l === "fr"
      ? { d: "fr", m: "prefix-and-default" }
      : { d: "en", o: "https://en.example.test", m: "never" },
  (l) =>
    l === "de"
      ? { d: "de", o: "https://de.example.test", m: "as-needed" }
      : { d: "en", m: "never" },
];
/** What the core is handed: the destination, through the seeded bug if any. */
const coreDest = (modes: Modes | undefined, dest: Dest | undefined) =>
  modes && modes.bug && dest ? modes.bug(dest) : dest;
const coreDestOf = (modes: Modes | undefined, destOf: DestOf | undefined): DestOf | undefined =>
  modes && modes.bug && destOf ? (l, op) => modes.bug!(destOf(l, op)) : destOf;

export const LOCALES = ["en", "de", "fr"] as const;
export const MODES: Mode[] = ["always", "as-needed", "never", "prefix-and-default"];

/** mulberry32: the same sequence on every run */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An answer as data: a value, or an error by its code and message. */
export const run = (f: () => unknown): unknown => {
  try {
    const v = f();
    return v instanceof Set ? [...v] : v;
  } catch (error) {
    return "throw:" + (error as { code?: string }).code + ":" + (error as Error).message;
  }
};
const isThrow = (x: unknown) => typeof x === "string" && x.startsWith("throw:");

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

export function paths(random: () => number, map: Map_, n: number): string[] {
  const out = new Set<string>(["/", "//about", "/%ZZ", "/about/", "/blog/x/", "/de/about"]);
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

/** Translated values: some valid, some each `param_*` error. */
export const VALUES: (E.LocaleParams | undefined)[] = [
  undefined,
  { de: { x: "hallo" }, fr: { x: "salut" } },
  { de: { r: ["a", "b"] }, fr: { r: [] } },
  { de: { x: "" } },
  { de: { x: ".." } },
  { de: { r: "a" } },
  { fr: { nope: "x" } },
  { de: { x: "\ud800" } },
];

export const PARAMS: Record<string, unknown>[] = [
  {},
  { x: "a", y: "b", r: ["c", "d"] },
  { x: "a b/c", r: ["%", "é"] },
  { x: ["a"] },
  { r: [] },
  { x: "a", y: "b", r: "c" },
  { x: ".", y: "b" },
  { x: "a", y: "b", r: Object.assign(new Array<string>(2), { 1: "c" }) }, // a hole
];

export function shapes(over: Partial<Shape>, modes: Mode[] = MODES): Shape[] {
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

/** Random valid maps from a vocabulary: keys, per-locale values and `false`s. */
export function randomMaps(seed: number, n: number, unprefixed?: readonly string[]): Map_[] {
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

/** The tally of one run: per category, equal and differing answers, and what was reached. */
export interface Tally {
  equal: Record<string, number>;
  differ: Record<string, { n: number; first: unknown }>;
  reach: Set<string>;
}
export const tally = (): Tally => ({ equal: {}, differ: {}, reach: new Set() });

function eq(t: Tally, cat: string, engine: unknown, core: unknown, input: unknown): void {
  if (isThrow(engine)) t.reach.add("error:" + String(engine).split(":")[1]);
  else if (engine === "") t.reach.add("url:none");
  else if (typeof engine === "string") t.reach.add("url");
  const a = JSON.stringify(engine);
  if (a === JSON.stringify(core)) t.equal[cat] = (t.equal[cat] ?? 0) + 1;
  else (t.differ[cat] ??= { n: 0, first: { input, engine, core } }).n++;
}

/**
 * The table the core reads: the engine's `browserTable`, as `withComvi()` writes it. `corrupt`
 * (the seeded bug of the oracle's own check) changes it after the build.
 */
export type Corrupt = (t: C.Table) => void;
const tableFor = (map: Map_, corrupt?: Corrupt): C.Table | undefined => {
  const t = E.browserTable(map as E.PathnamesMap, LOCALES) as C.Table | undefined;
  if (t && corrupt) corrupt(t);
  return t;
};

/**
 * The core against the engine on one map and its routings: the reverse match (`usePathname`,
 * the switch), the template and value encoders, the URL writer and the cookie rule. `prod`: only
 * the inputs the engine accepts (production checks nothing; development throws the engine's
 * codes and messages).
 */
export function compareCore(
  t: Tally,
  map: Map_,
  shps: Shape[],
  random: () => number,
  prod: boolean,
  corrupt?: Corrupt,
  modes?: Modes,
): void {
  const e = E.compilePathnames(map as E.PathnamesMap, false)!;
  const c = tableFor(map, corrupt)!;
  const ps = paths(random, map, 16);
  const refs: E.PageRef[] = [];
  for (const s of shps) {
    const unprefixed = E.unprefixedLocales(s.localePrefix, s.locales);
    for (const p of ps) {
      for (const l of s.locales)
        for (const u of [undefined, unprefixed]) {
          const r = run(() => E.resolvePath(e, p, l, u)) as E.Resolved;
          eq(
            t,
            "resolvePath",
            r,
            run(() => C.resolvePath(c, p, l, u)),
            [p, l, u],
          );
          if (r && typeof r === "object") {
            t.reach.add("t" + r.t + (r.t === 0 ? "via" + r.via : ""));
            refs.push({ key: r.key, captures: r.captures });
          }
        }
      for (const l of s.locales)
        for (const u of [undefined, unprefixed])
          eq(
            t,
            "toCanonical",
            run(() => E.toCanonical(e, p, l, u)),
            run(() => C.toCanonical(c, p, l, u)),
            [p, l, u],
          );
    }
    for (const key of Object.keys(map))
      for (const params of PARAMS) {
        const r = run(() => E.templateRef(e, key, params as E.ParamValues));
        if (prod && isThrow(r)) continue;
        eq(
          t,
          "templateRef",
          r,
          run(() => C.templateRef(c, key, params as C.ParamValues)),
          [key, params],
        );
        if (r && typeof r === "object") refs.push(r as E.PageRef);
      }
    if (!prod)
      eq(
        t,
        "templateRef",
        run(() => E.templateRef(e, "/not/[a]/key", {})),
        run(() => C.templateRef(c, "/not/[a]/key", {})),
        "/not/[a]/key",
      );
  }
  const sample = refs.filter(() => random() < 0.25).slice(0, 24);
  for (const s of shps) {
    const dests: (Dest | undefined)[] = [
      undefined,
      { d: s.defaultLocale },
      { d: "de" },
      { d: "fr", o: "https://fr.example.test/base" },
      ...(modes ? modeDests(s) : []),
    ];
    for (const ref of sample)
      for (const l of s.locales)
        for (const op of [0, 1, 2] as const)
          for (const dest of dests)
            for (const values of VALUES.filter(() => random() < 0.3)) {
              const o = { op, dest, values, slash: random() < 0.3 };
              const a = run(() => E.pageUrl(e, s, ref, l, o));
              if (prod && isThrow(a)) continue;
              eq(
                t,
                "pageUrl",
                a,
                run(() => C.pageUrl(c, s, ref, l, { ...o, dest: coreDest(modes, dest) })),
                [ref, l, o],
              );
            }
    for (const ref of sample) {
      if (!prod)
        for (const values of VALUES)
          eq(
            t,
            "usableValues",
            run(() => E.usableValues(e, ref, values)),
            run(() => C.usableValues(c, ref, values)),
            [ref, values],
          );
      for (const l of s.locales)
        for (const values of VALUES) {
          const a = run(() => E.localizedRef(e, ref, values, l));
          if (prod && isThrow(a)) continue;
          eq(
            t,
            "localizedRef",
            a,
            run(() => C.localizedRef(c, ref, values, l)),
            [ref, values, l],
          );
        }
      const prev = sample[Math.floor(random() * sample.length)]!;
      const destOf: DestOf | undefined =
        random() < 0.5
          ? undefined
          : modes && random() < 0.6
            ? modeDestOfs[Math.floor(random() * modeDestOfs.length)]
            : (l: string): Dest => ({ d: l === "fr" ? "fr" : "en" });
      for (const shown of s.locales)
        for (const cookie of [undefined, "en", "de", "fr", "xx"])
          for (const previous of [undefined, { ref: prev, locale: "de" }, { ref, locale: "fr" }])
            eq(
              t,
              "recordsLocale",
              run(() => E.recordsLocale(e, s, ref, shown, cookie, previous, destOf)),
              run(() =>
                C.recordsLocale(c, s, ref, shown, cookie, previous, coreDestOf(modes, destOf)),
              ),
              [ref, shown, cookie],
            );
    }
  }
}

const QUERY = { q: "1", n: "2" };

/**
 * The href contract at the API (`urlOf`, what the router and `getPathname` send; `linkHref`,
 * what `<Link>` hands to Next's link, as Next formats it) against the engine, on the inputs the
 * contract supports: a key (literal: with a query and hash, one trailing slash, as an object;
 * a template: `{ pathname, params, query, hash }`), a concrete path a key's pattern matches, a
 * path off the map, an external, relative or `?`/`#` href, and `""`.
 */
export function compareHrefs(
  t: Tally,
  map: Map_,
  shps: Shape[],
  random: () => number,
  prod: boolean,
  corrupt?: Corrupt,
  modes?: Modes,
): void {
  const e = E.compilePathnames(map as E.PathnamesMap, false)!;
  const ps = paths(random, map, 8);
  for (const s of shps) {
    const routing = { ...s, locales: [...s.locales], pathnames: map, t: tableFor(map, corrupt) };
    const r = routing as unknown as Routing;
    const destOfs: (DestOf | undefined)[] = [
      undefined,
      (l) => ({ d: l === "fr" ? "fr" : "en" }),
      (l) => (l === "fr" ? { d: "fr", o: "https://fr.example.test" } : { d: "en" }),
      ...(modes ? modeDestOfs : []),
    ];
    for (const l of s.locales)
      for (const op of [0, 1] as const)
        for (const destOf of destOfs) {
          const dest = destOf && destOf(l, op);
          const core = coreDestOf(modes, destOf);
          const both = (cat: string, href: unknown, engine: unknown) => {
            eq(
              t,
              cat,
              engine,
              run(() => urlOf(r, href as never, l, op, core as never)),
              [href, l, op],
            );
            eq(
              t,
              cat + " <Link>",
              engine,
              run(() => {
                const x = linkHref(r, href as never, l, op, core as never);
                return typeof x === "string" ? x : formatUrl(x);
              }),
              [href, l, op],
            );
          };
          const formatted = (href: string) => run(() => E.formatUrl(e, s, href, l, { op, dest }));
          const withSuffix = (url: unknown, o: object) =>
            typeof url === "string" && url && !isThrow(url)
              ? formatUrl({ pathname: url, ...o })
              : url;
          for (const key of Object.keys(map)) {
            if (!key.includes("[")) {
              for (const suffix of ["", "?q=1#h", "#h", "?a=b&c=d"])
                both("a key, a query and a hash", key + suffix, formatted(key + suffix));
              both("a key, one trailing slash", key + "/", formatted(key + "/"));
              both(
                "{ pathname: key, query, hash }",
                { pathname: key, query: QUERY, hash: "h" },
                withSuffix(formatted(key), { query: QUERY, hash: "h" }),
              );
            } else
              for (const params of PARAMS) {
                const ref = run(() => E.templateRef(e, key, params as E.ParamValues));
                if (prod && isThrow(ref)) continue;
                const url = isThrow(ref)
                  ? ref
                  : run(() => E.pageUrl(e, s, ref as E.PageRef, l, { op, dest }));
                both("{ pathname: key, params }", { pathname: key, params }, url);
                both(
                  "{ pathname: key, params, query, hash }",
                  { pathname: key, params, query: { q: "1" }, hash: "#h" },
                  withSuffix(url, { query: { q: "1" }, hash: "#h" }),
                );
              }
          }
          for (const p of ps) {
            // in the contract: a clean path that is no localized URL and no other page's slug
            if (E.cleanPath(p) !== p || E.localeOf(p.split("/")[1]!, LOCALES)) continue;
            // (the engine also reads another locale's slug of one page as that page: no key,
            // out of the contract, whose path is the key filled, never another)
            const ref = E.resolveHref(e, p);
            if (ref && E.canonicalOf(e, ref) !== p.replace(/(.)\/$/, "$1")) continue;
            both(ref ? "a concrete path of a key" : "a path off the map", p, formatted(p));
            // not clean: cleaned and prefixed, never looked up (no key, no pattern's capture)
            both(
              "an unclean path: cleaned and prefixed as written",
              "/x/.." + p,
              run(() => E.finishUrl(s, p, l, { op, dest })),
            );
          }
          // a string written `//host` leaves the site without an explicit origin: no URL
          both("a string written //host: no URL", "//cdn.example.com/x", "");
          for (const ext of [
            "https://example.com/a?x=1#y",
            "mailto:a@b.c",
            "#top",
            "?page=2",
            "about",
            "./x",
            "../x",
          ])
            both("external, relative, ?/#: as written", ext, ext);
          both(
            "an object with an origin (http): as written",
            { protocol: "https", host: "example.com", pathname: "/a", query: { x: "1" } },
            formatUrl({
              protocol: "https",
              host: "example.com",
              pathname: "/a",
              query: { x: "1" },
            }),
          );
          both('no URL ("")', "", "");
        }
  }
}

/**
 * The switch (`switchLocalePath`) against the same wiring on the engine: the page the browser's
 * URL is in the current locale (`resolvePath`), its URL in the target (`pageUrl`), a path off the
 * map prefixed (`finishUrl`); in development a locale whose values the engine rejects has none.
 * And the documented switcher, `<Link href={switchLocalePath(l)} locale={l}>`: a prefixed switch
 * URL goes to Next as it is.
 */
export function compareSwitch(
  t: Tally,
  map: Map_,
  random: () => number,
  prod: boolean,
  corrupt?: Corrupt,
  modes?: Modes,
): void {
  const e = E.compilePathnames(map as E.PathnamesMap, false)!;
  const values = [...VALUES, { de: { x: undefined } }, { de: { nope: undefined }, fr: {} }];
  for (const localePrefix of MODES)
    for (const prefixes of [undefined, { de: "/deutsch", fr: "/fr-fr" }]) {
      if (prefixes && localePrefix === "never") continue;
      const routing = {
        locales: [...LOCALES],
        defaultLocale: "en",
        localePrefix,
        pathnames: map,
        ...(prefixes && { localePrefixes: prefixes }),
        t: tableFor(map, corrupt),
      } as unknown as Routing;
      for (const p of paths(random, map, 8))
        for (const pathname of [p, "/de" + p, "/fr" + p, "/deutsch" + p])
          for (const current of LOCALES)
            for (const target of [...LOCALES, "xx"]) {
              const v = values[Math.floor(random() * values.length)] as E.LocaleParams | undefined;
              const destOf: DestOf | undefined =
                random() < 0.3
                  ? modes && random() < 0.6
                    ? modeDestOfs[Math.floor(random() * modeDestOfs.length)]
                    : (l: string) => ({ d: l })
                  : undefined;
              const unp = random() < 0.2 ? LOCALES : undefined;
              const engine = run(() => {
                if (!LOCALES.includes(target as never)) return "";
                const op = target === current ? 0 : 1;
                const dest = destOf && destOf(target, op);
                const rest = pathWithoutLocale(routing, pathname, current);
                const ref = E.resolvePath(
                  e,
                  rest,
                  current,
                  unp || E.unprefixedLocales(localePrefix, LOCALES),
                );
                const given = v && Object.prototype.hasOwnProperty.call(v, target) && v[target];
                if (given) {
                  if (prod && isThrow(run(() => ref && E.localizedRef(e, ref, v, target))))
                    return "skip";
                  if (!prod) {
                    if (ref && isThrow(run(() => E.localizedRef(e, ref, v, target)))) return "";
                    if (!ref && Object.keys(given).some((n) => given[n] !== undefined)) return "";
                  }
                }
                return ref
                  ? E.pageUrl(e, routing, ref, target, {
                      op,
                      values: v,
                      slash: rest.length > 1 && rest.endsWith("/"),
                      dest,
                    })
                  : // a request path read as `//host` leaves the site: no URL (the href rule)
                    rest.startsWith("//")
                    ? ""
                    : E.finishUrl(routing, rest, target, { op, dest });
              });
              if (engine === "skip") continue;
              const url = run(() =>
                switchLocalePath(
                  routing,
                  pathname,
                  current,
                  target,
                  v,
                  coreDestOf(modes, destOf),
                  unp,
                ),
              );
              eq(t, "switchLocalePath", engine, url, [pathname, current, target, v, localePrefix]);
              // the documented switcher: a prefixed switch URL handed to `<Link locale>`
              const op = target === current ? 0 : 1;
              if (
                typeof url === "string" &&
                url &&
                E.localeOf(url.split("/")[1]!, LOCALES, prefixes) === target &&
                E.cleanPath(url.split(/[?#]/)[0]!) === url.split(/[?#]/)[0]
              ) {
                const link = run(() => {
                  const x = linkHref(routing, url, target, op, coreDestOf(modes, destOf));
                  return typeof x === "string" ? x : formatUrl(x);
                });
                eq(t, "<Link href={switchLocalePath(l)} locale={l}>: as it is", url, link, [
                  url,
                  target,
                ]);
              }
            }
    }
}

/** The fixed maps of each category the oracle covers. */
export const FIXED: Map_[] = [
  { "/about": { de: "/ueber-uns", fr: "/a-propos" }, "/blog/[x]": { de: "/artikel/[x]" } },
  {
    "/about": { de: "/ueber-uns", fr: false },
    "/[x]/help": {},
    "/blog/[...r]": { fr: "/blog-fr/[...r]" },
  },
  { "/about": { de: "/ueber-uns" }, "/p/[x]": { de: "/s/[x]" }, "/x": false },
  {
    "/docs/[...r]": { de: "/doku/[...r]" },
    "/docs/[x]": {},
    "/docs/intro": {},
    "/opt/[[...r]]": { fr: "/opt-fr/[[...r]]" },
    "/[x]/[y]": {},
    "/b/[x]/c": { de: "/bb/[x]/cc" },
  },
  { "/about": { de: "/ueber-uns" }, "/c/[x]": { de: "/about/[x]" } },
  { "/a": { de: "/b" }, "/c/[x]": { fr: "/a/[x]" }, "/[x]": {} },
  { "/blog/[x]": { de: "/artikel/[x]" }, "/news": { de: "/artikel/neu" } },
  { "/legal": false, "/about": { de: false, fr: "/a-propos" }, "/blog/[x]": { fr: false } },
  { "/[a]/x": {}, "/x/[b]": {} },
  { "/[a]/[b]/c": {}, "/[a]/b/[c]": {} },
  { "/parcels": { de: "/pakete" } },
];
