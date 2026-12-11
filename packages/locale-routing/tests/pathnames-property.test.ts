/**
 * THE PROPERTY GATE of localized pathnames (design note F.2 #1; routing contract §6). It
 * replaces further design review: the running gate is the arbiter of the design.
 *
 * Corpus (seeded, fixed size): random configurations (2–5 pages over a tiny alphabet, every
 * segment kind of the adapter's grammar, 2–3 locales, `always` / `as-needed` / `never`, and
 * `prefix-and-default` copies (5.11), readable `ü` and upper-case values, a prototype-like
 * parameter name, pages and locales `false` (5.3), `redirectOn: "all"`, `trailingSlash`
 * true / false / unset (5.7), status 308 (5.9), custom prefixes (5.6), translated parameter
 * values in (l) (5.2)), most under the shape rule R1 and some not; a directed generator
 * (page 2 = page 1 with one parameter replaced by a literal); fixed configurations (Codex's
 * loop, the owner chain, the five-page chain, every counterexample this gate found); a
 * must-be-accepted list. The validator decides which are accepted; every rejection is
 * checked for a true reason in the entries the error names, by a brute-force witness
 * written here.
 *
 * Requests, for every accepted configuration: every URL of up to three segments over the
 * configuration's literals (encoded; the lower-case hex too), a free value and a locale
 * code, four segments over a narrower alphabet, one or two segments with every locale code
 * and `a%2Fb`, a trailing slash on the short ones, the ordinary pages; each unprefixed,
 * prefixed with the cookie's locale, with a detector that disagrees with the prefix, and
 * under `never` with no cookie (the slug's locale). Assertions:
 *
 * a. no loop, one redirect (the middleware of design note D.1); under `never` the named
 *    limit: k leading locale codes take at most k redirects;
 * b. the fixed point never reaches its hop bound (`routingWork.capped`);
 * c. the promise is kept: the redirect target renders the identity, `via: 1`;
 * d. vue-router 5 and 4 agree, on Nuxt's ONE route table (prefixes, the index page,
 *    ordinary pages, a nested child, map records `sensitive: true`, the two generation
 *    rules `rootTail` and `localeFreeSegment`), at every TERMINAL response, a 200 and an
 *    unmapped one included: the same page and parameters, or no record of the map;
 * e. Next agrees: `getSortedRoutes` over the keys under `/[locale]`, the index and the
 *    ordinary pages, dispatched at `/${locale}${canonical}`, decoded parameters; only a
 *    recognized invalid file tree is skipped;
 * f. round trip (B.5), with the canonical owner and the localized text from the reference:
 *    `via: 1`, or E1 by its own definition AND the reference's winning fixed point;
 * g. validation is not vacuous: every code of B.2 is thrown by the corpus;
 * h. under `never` one unprefixed URL is one page, whatever the cookie;
 * i. the reference resolver (the 2.4 table and the B.3 fixed point, brute force from the
 *    text) gives the same key, parameters and `via` for every first response; with `false`
 *    (5.3) also the outcome: a page outside i18n bypassed without a prefix and 404 with one,
 *    a disabled page 404 or ONE reselection to the locale the reference picks;
 * k. a terminal 200 never renders a page in a locale where it is `false`, and a disabled
 *    locale never appears in its alternates (a page outside i18n has none);
 * l. template hrefs (5.5): from (key, decoded params) every generated URL reads back as the
 *    same identity, or is `""` exactly where the reference says the identity has no URL;
 *    encoding errors are the reference's.
 * m. `hasUrl` answers what `pageUrl(...) !== ""` answers without values, every operation;
 * o. linear matching (review R2b, B1): every pattern of the Nuxt tables, built by the core's
 *    own `catchAllPattern` and `localeFreeSegment` (the functions the module calls), runs on
 *    hostile paths of its own record (empty segments, `%2F` runs, long segments and long
 *    paths) within a counted bound that grows linearly (`@comvi/test-utils/regexSteps`); and
 *    paths with an empty segment, short and long, give the same answer on both routers.
 * t. a page missing in the visitor's language keeps their language (owner 02.12.2026): the
 *    document request that follows a reselection records its locale only where the page has a
 *    URL in the cookie's locale (the core's `recordsLocale` against the text's `refHasUrl`).
 * s. URL safety (D.5) with dot segments: every href built from `.`, `..` and their
 *    percent-encoded spellings around the configuration's literals and prefixes, through
 *    `formatUrl` in every locale and operation, and every such request path through the
 *    middleware, emits a URL that, PARSED against a base, stays on the origin, starts with
 *    exactly one `/` and (an href) stays under the locale's prefix where the URL has one.
 *    (Before this, the corpus never held a dot segment: `literalsOf` drops `.`/`..`, a
 *    template's `.`/`..` value is an encoding error, and nothing here parsed an emitted URL,
 *    so `/de/..//evil.com` passed.)
 *
 * NOT covered here (each has its own tests): `formatUrl` beyond (s) and stage 0 of the generator,
 * `suffixFor` and `setQueryParamInSuffix`, `finishUrl` with `op` 1/2 or a `dest`,
 * `collectAlternates` beyond (k), the adapters' cookies and headers, Accept-Language beyond
 * the one reselection. Domains (D1) run in their own stream at the end of this file.
 *
 * Rejected though safe, may be relaxed later (conservative rules, each a fixture of
 * `config-errors.test.ts`):
 * - `unprefixed_shadow` on `{ "/posts/[slug]": { en: "/blog/[slug]", de: "/blog/[slug]" },
 *   "/blog/new": {} }` under `never`: both locales have the same public records, but the rule
 *   compares the locale's shadow with the keys'; the fix it names is the key `/posts/new`.
 * - `root` on Nuxt's `/[[x]]` alone; `key_chars` on non-ASCII keys; `unsafe_char` on spaces.
 *
 * Named, counted cases (the frameworks' own behaviour): Next's root optional catch-all as the
 * index page; Next's `_NEXTSEP_` stripping; a malformed escape (vue-router matches it as a
 * parameter, Next's matcher throws: the adapters pass it through); the leading-locale limit.
 *
 * Deterministic: a fixed seed, a fixed number of configurations; the seed and the
 * configuration are printed with every failure. No timing anywhere.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { getSortedRoutes } from "next/dist/shared/lib/router/utils/sorted-routes";
import { getRouteRegex } from "next/dist/shared/lib/router/utils/route-regex";
import { getRouteMatcher } from "next/dist/shared/lib/router/utils/route-matcher";
import { createRouterMatcher as createRouterMatcher5, START_LOCATION as START5 } from "vue-router";
import {
  createRouterMatcher as createRouterMatcher4,
  START_LOCATION as START4,
} from "vue-router-4";
import {
  alternatesOf,
  canonicalOf,
  checkLocalePrefixes,
  customLocale,
  domainDestOf,
  domainRedirectUrl,
  domainsUnprefixed,
  type DomainConfig,
  type LocaleDetectionSource,
  compilePathnames,
  encodeSegment,
  finishUrl,
  formatUrl,
  redirectStatus,
  resolveAcceptLanguage,
  hasUrl,
  recordsLocale,
  impliesDefault,
  incomingOp,
  pageUrl,
  selectLocale,
  templateRef,
  catchAllPattern,
  localeFreeSegment,
  localeOf,
  pathIn,
  parseTemplate,
  pathOf,
  resolvePath,
  resolveHref,
  rootTail,
  routingWork,
  slugLocale,
  splitLocalePrefix,
  validatePathnames,
  type Captures,
  type CompiledPathnames,
  type LocalePrefixMode,
  type LocaleParams,
  type PathnamesMap,
  prefixUse,
  type LocaleVia,
  type RoutingShape,
} from "../src/index";
import { validatePathnames as validateBefore } from "./reference/validate-before-r3";
import { linearWork, routePatterns, type RoutePattern } from "@comvi/test-utils/regexSteps";
import { domainScope } from "./helpers/test-only";

export const SEED = 0x0c0ffee;
const CONFIGS_PER_GRAMMAR = 260;
/** Configurations of the directed generator (page 2 = page 1 with a literal), per grammar. */
const DIRECTED_PER_GRAMMAR = 60;
/** Floors of item 15's counters (accepted configurations), set below the measured values. */
const FLOORS = {
  ranked: 100,
  owner: 70,
  public: 70,
  withFalse: 60,
  bypassRedirects: 100,
  // R2b B1 (measured 02.12.2026: 1,102 patterns, 8 unprefixed root catch-alls, 418,970 paths)
  routePatterns: 880,
  rootTails: 6,
  emptySegments: 335_000,
};
/** The gate fails if the validator accepts fewer configurations than this share. */
/**
 * What the corpus counted on 02.12.2026 (the fixed seed: the same numbers every run). The
 * gate's floor for each is 80 % of it; a change that moves one past that is a change of the
 * corpus, and the numbers here are updated with it.
 */
const MEASURED = {
  accepted: 366,
  requests: 4_036_497,
  vueChecked: 1_311_496,
  nextChecked: 479_317,
  roundTrips: 192_172,
  e1: 1_847,
  e2: 144_600,
  neverLimit: 119_660,
  rootCatchAll: 38,
  oracleChecked: 4_036_497,
  nextSep: 4_330,
  limitIdentity: 41_205,
  emitted: 172_334,
  vueTrailingEmpty: 21_974,
  malformedVueParam: 23_968,
  malformedNextThrows: 28_068,
  withRankedIntersection: 239,
  withOwnerHop: 165,
  withPublicHop: 133,
  withFalse: 245,
  bypassed: 4_555,
  bypassRedirects: 139,
  notFound: 74_472,
  reselected: 6_699,
  reselectedHeader: 4_128,
  withAll: 63,
  withBoth: 44,
  keptPrefix: 14_499,
  withPrefixes: 35,
  alternates: 76_286,
  hrefs: 24_123,
  hrefEmpty: 5_069,
  hrefErrors: 4_170,
  hrefLimit: 496,
  hrefTranslated: 7_723,
  hasUrlChecked: 576_516,
  slashOn: 420_052,
  slashOff: 499_934,
  slashDot: 4_376,
  permanentChecked: 25_677,
  dotHrefs: 299_356,
  dotRequests: 41_316,
  // (t): a reselection happens only where the page has no URL in the cookie's locale, so its
  // follow-up always keeps the cookie (cookieRecorded is 0 by construction; the recording side
  // is the matrix's row "reselection cookie (6)")
  cookieKept: 6_699,
  emptySegments: 418_970,
} as const;
const MIN_ACCEPTED_SHARE = 0.3;
const B2_CODES = [
  "unprefixed_false",
  "all_false",
  "false_param",
  "false_overlap",
  "segment",
  "optional_not_last",
  "dot_segment",
  "shape",
  "overlap",
  "optional_shadow",
  "unprefixed_overlap",
  "unprefixed_shadow",
] as const;

// ---------------------------------------------------------------------------
// Configurations
// ---------------------------------------------------------------------------

type Grammar = "next" | "nuxt";
export interface Config {
  grammar: Grammar;
  locales: string[];
  mode: LocalePrefixMode;
  /** `false` for a page outside i18n, a locale `false` for a page switched off there (5.3) */
  map: Record<string, Record<string, string | false> | false>;
  /** `localeDetection.redirectOn` under `as-needed`; unset: `"root"` */
  redirectOn?: "all";
  /** routing contract 5.7; unset: as written */
  trailingSlash?: boolean;
  /** routing contract 5.6: custom prefixes (never under `never`, where they are inert) */
  prefixes?: Record<string, string>;
  /** routing contract 5.9; unset: 307 */
  redirectStatusCode?: 308;
}

/**
 * The request's Accept-Language in the model: present with a cookie only (so the first
 * selection, cookie first, is unchanged), naming every other locale in q order, starting
 * after the cookie's. Read when a reselection skips the cookie's locale (C1 review N10); its
 * candidates are matched against the locales the page has a URL in (X1), so a switched-off
 * first entry skips that entry, not the header.
 */
const headerOf = (locales: readonly string[], cookie: string | undefined): string[] => {
  if (!cookie) return [];
  const at = locales.indexOf(cookie);
  return locales.map((_, i) => locales[(at + 1 + i) % locales.length]!).filter((l) => l !== cookie);
};
/** The model's header text: q 1, 0.9, 0.8, … in that order. */
const headerText = (list: readonly string[]) =>
  list.map((l, i) => (i ? `${l};q=${(1 - i / 10).toFixed(1)}` : l)).join(",");

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEY_LITERALS = ["a", "b", "c"];
/** Values may be readable text (`ü`, requested in both hex cases) and upper case. */
const VALUE_LITERALS = ["a", "b", "c", "d", "e", "ü", "E"];
/** A prototype-like parameter name (B1r items 1, 15). */
const PARAMS = ["x", "constructor"];

/**
 * `false` (5.3) is drawn from its own stream, so the corpus is the one the gate had before
 * with pages and locales switched off on top: a page outside i18n (rarely one that starts
 * with a parameter, `false_param`), a locale off for one page (rarely under `never`, where it
 * is `unprefixed_false`), rarely every locale (`all_false`).
 */
let offRng = mulberry32(SEED ^ 0xfa15e);
function generate(rng: () => number, grammar: Grammar): Config {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const chance = (p: number) => rng() < p;
  const off = (p: number) => offRng() < p;
  const locales = chance(0.5) ? ["en", "de"] : ["en", "de", "fr"];
  const mode = pick(["always", "as-needed", "never"] as const);
  const tails = grammar === "next" ? ["[...", "[[..."] : ["[[", "["];
  const tailSegment = (name: string) => {
    const open = pick(tails);
    return open === "[..."
      ? `[...${name}]`
      : open === "[[..."
        ? `[[...${name}]]`
        : open === "[["
          ? `[[${name}]]`
          : `[...${name}]`;
  };
  /** A key: 1–3 segments; literals, parameters, maybe a tail; rarely a planted grammar error. */
  const template = (literals: readonly string[]) => {
    const length = 1 + Math.floor(rng() * 3);
    const free = [...PARAMS];
    const segments: string[] = [];
    for (let i = 0; i < length; i++) {
      const last = i === length - 1;
      if (free.length && chance(0.35)) {
        const name = free.splice(Math.floor(rng() * free.length), 1)[0]!;
        segments.push(last && chance(0.4) ? tailSegment(name) : `[${name}]`);
      } else segments.push(pick(literals));
    }
    if (chance(0.02)) segments.splice(1, 0, chance(0.5) ? ".." : ".");
    if (chance(0.02) && free.length) segments.unshift(tailSegment(free[0]!));
    if (chance(0.01)) segments.push(`${pick(literals)}-[z]`);
    return "/" + segments.join("/");
  };
  /** A translation under R1: the key's literal segments renamed, its dynamic ones kept. */
  const translate = (key: string) => {
    const segments = key.split("/").slice(1);
    if (segments.every((s) => !s.includes("["))) {
      const length = 1 + Math.floor(rng() * 2);
      return "/" + Array.from({ length }, () => pick(VALUE_LITERALS)).join("/");
    }
    return (
      "/" +
      segments.map((s) => (s.includes("[") || chance(0.5) ? s : pick(VALUE_LITERALS))).join("/")
    );
  };
  const map: Config["map"] = {};
  const pages = 2 + Math.floor(rng() * 4);
  for (let guard = 0; Object.keys(map).length < pages && guard < 50; guard++) {
    const key = template(KEY_LITERALS);
    if (key in map) continue;
    const values: Record<string, string> = {};
    for (const locale of locales) {
      if (!chance(0.55)) continue;
      values[locale] = chance(0.92) ? translate(key) : template(VALUE_LITERALS);
      // B1r3: rarely a first segment that is a locale code in another case (`/EN/b`), which
      // the prefix reader takes as a prefix: rejected (`locale_segment`), and (a) shows why.
      const v = values[locale]!.split("/");
      if (chance(0.04) && !v[1]!.includes("[")) {
        const code = pick(locales);
        v[1] = chance(0.5) ? code.toUpperCase() : code[0]!.toUpperCase() + code.slice(1);
        values[locale] = v.join("/");
      }
    }
    const page: Record<string, string | false> = values;
    for (const locale of locales) if (off(mode === "never" ? 0.005 : 0.12)) page[locale] = false;
    if (off(0.004)) for (const locale of locales) page[locale] = false;
    // a page outside i18n starts with a literal (`false_param` otherwise: drawn rarely)
    map[key] = off(key.startsWith("/[") ? 0.01 : 0.1) ? false : page;
  }
  return { grammar, locales, mode, map };
}

/**
 * The directed generator (B1r item 15): page 2 is page 1 with one parameter replaced by a
 * literal, in the key and in every value, so the two meet at different rank, the shape
 * random corpora rarely build and every owner and public hop needs.
 */
function directed(rng: () => number, grammar: Grammar): Config {
  for (;;) {
    const config = generate(rng, grammar);
    const keys = Object.keys(config.map).filter((k) => /\/\[\w+\]/.test(k));
    if (!keys.length) continue;
    const key = keys[Math.floor(rng() * keys.length)]!;
    const segments = key.split("/");
    const at = segments.findIndex((x) => /^\[\w+\]$/.test(x));
    const literal = (list: readonly string[]) => list[Math.floor(rng() * list.length)]!;
    segments[at] = literal(KEY_LITERALS);
    const twin = segments.join("/");
    if (twin in config.map) continue;
    const source = config.map[key]!;
    const values: Record<string, string | false> = {};
    for (const [locale, value] of Object.entries(source || {})) {
      if (value === false) {
        values[locale] = false;
        continue;
      }
      const v = value.split("/");
      if (v[at] === key.split("/")[at]) v[at] = literal(VALUE_LITERALS);
      values[locale] = v.join("/");
    }
    config.map[twin] = source === false ? false : values;
    return config;
  }
}

/** Configurations of the directed generator whose literal twin is a page outside i18n, per grammar. */
const DIRECTED_FALSE_PER_GRAMMAR = 40;
/**
 * The directed generator with the twin `false` (C1 review N10): the literal twin is the
 * canonical owner of some identities of the pattern page, so a request naming such an
 * identity reaches a page outside i18n at another URL (one redirect there).
 */
function directedFalse(rng: () => number, grammar: Grammar): Config {
  for (;;) {
    const config = directed(rng, grammar);
    const twin = Object.keys(config.map).at(-1)!;
    if (twin.startsWith("/[")) continue; // `false_param`
    config.map[twin] = false;
    return config;
  }
}

/**
 * Codex's four-page loop (routing contract §6): with free-form values the canonical
 * owners hop `/de/r/v/f` -> `/de/s/u/g` -> `/de/r/v/f`. The shape rule rejects it.
 */
export const CODEX_LOOP: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "as-needed",
  map: {
    "/a/[x]/u": { de: "/r/v/[x]" },
    "/a/f/[y]": { de: "/s/[y]/g" },
    "/a/[z]/v": { de: "/s/u/[z]" },
    "/a/g/[w]": { de: "/r/[w]/f" },
  },
};

/**
 * A chain of two canonical owners, written by hand because random corpora rarely build
 * one: `/de/k/m/n` is the key of the first page (`x = m, y = n`), whose German path
 * `/d/m/n` the second page wins, whose canonical path `/q/m/n` is the third page's.
 * The fixed point is the third page; stopping after one hop answers the second.
 */
export const OWNER_CHAIN: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "as-needed",
  map: {
    "/k/[x]/[y]": { de: "/d/[x]/[y]" },
    "/q/m/[y]": { de: "/d/m/[y]" },
    "/q/m/n": { de: "/t" },
  },
};

/**
 * B1r item 15: a hand-written chain over five pages, owner → public → owner → public.
 * `/de/d/m/n/o/p` is page 1 (`/k/[a]/…`, de `/d/…`); its canonical path is owned by page 2,
 * whose German path page 3 wins, whose canonical path page 4 owns, whose German path is
 * page 5's literal. Five segments: past the random URLs' depth.
 */
export const FIVE_PAGE_CHAIN: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "as-needed",
  map: {
    "/k/[a]/[b]/[c]/[d]": { de: "/d/[a]/[b]/[c]/[d]" },
    "/k/m/[b]/[c]/[d]": { de: "/e/m/[b]/[c]/[d]" },
    "/q/m/n/[c]/[d]": { de: "/e/m/n/[c]/[d]" },
    "/q/m/n/o/[d]": { de: "/f/m/n/o/[d]" },
    "/z/z": { de: "/f/m/n/o/p" },
  },
};

/**
 * The counterexample this gate found in design note D.1 as written (step 4 passes
 * `shared` only without a prefix): under `never`, `/en/a/a/d` was read without the
 * German template, passed through to `/a/a/d`, and that request was redirected again.
 */
export const NEVER_PREFIXED: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "never",
  map: {
    "/[y]/a/b": { en: "/[y]/c/d", de: "/[y]/a/d" },
    "/a/b": { en: "/c/b", de: "/b/d" },
    "/c": { en: "/a" },
  },
};

/**
 * B1r item 4: under `never` a key both locales displace, `/a/[s]`, is the German record of
 * another page: `/a/q` was `/b/[s]` with a German cookie and `/a/[s]` (redirected to
 * `/x/q`) with an English one. The key space is a member of the shared table.
 */
export const NEVER_DISPLACED_KEY: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "never",
  map: { "/a/[s]": { en: "/x/[s]", de: "/y/[s]" }, "/b/[s]": { de: "/a/[s]" } },
};

/**
 * A counterexample the strengthened gate found (B1r item 15, NEW): under `never` B1
 * accepted a literal page that outranks a translated template in German only. `/blog/neu`
 * was the blog page with an English cookie and `/artikel/neu` with a German one (the
 * public-winner hop runs in the cookie's locale). Now `unprefixed_shadow`.
 */
export const NEVER_SHADOW: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "never",
  map: { "/blog/[s]": { de: "/artikel/[s]" }, "/artikel/neu": {} },
};

/** B1r2 item 6, Codex's example: a first visit to `/info` under `never`, no cookie, is German. */
export const NEVER_SLUG: Config = {
  grammar: "next",
  locales: ["en", "de"],
  mode: "never",
  map: { "/about": { de: "/info" } },
};

/**
 * B1r item 12, Codex's two Nuxt cases, which the framework tables must show: a mapped root
 * catch-all `/[...rest]` takes `/de` from the index page (vue-router ranks
 * `/de/:rest(.*)*` above `/de`), and `/[section]/help`, unprefixed for the default locale,
 * answers `/de/help` with `section = de`.
 */
export const NUXT_ROOT_TAIL: Config = {
  grammar: "nuxt",
  locales: ["en", "de"],
  mode: "as-needed",
  map: { "/[...rest]": {}, "/a": { de: "/b" } },
};
export const NUXT_FIRST_PARAM: Config = {
  grammar: "nuxt",
  locales: ["en", "de"],
  mode: "as-needed",
  map: { "/[section]/help": {} },
};

/**
 * B1r item 2: a detector answers `fr` for `/de/d/k/z`. Decoded in German, the page is
 * `/a/[p]/[q]`; stabilized in German it rendered `/fr/f/k/z`, which redirected again to
 * `/fr/sale`. Stabilized in the render locale, one redirect.
 */
export const DETECTOR_SPLIT: Config = {
  grammar: "next",
  locales: ["en", "de", "fr"],
  mode: "as-needed",
  map: {
    "/a/[p]/[q]": { de: "/d/[p]/[q]", fr: "/f/[p]/[q]" },
    "/c/k/[r]": { fr: "/f/k/[r]" },
    "/c/k/z": { fr: "/sale" },
  },
};

// ---------------------------------------------------------------------------
// A brute-force reference, written independently of the core: string templates,
// a regex-free segment matcher, the rank of design note B.1.
// ---------------------------------------------------------------------------

interface Ref {
  /** fixed segments: a literal, or `{ n }` */
  f: Array<string | { n: string }>;
  /** 0 none, "opt" [[n]], "rest1" one or more, "rest0" zero or more */
  tail: 0 | "opt" | "rest1" | "rest0";
  n: string;
}

const refParsed = new Map<string, Ref>();
/** A template's text, parsed (memoized: the reference runs per request). */
function refParse(path: string, grammar: Grammar): Ref {
  const id = grammar + path;
  let ref = refParsed.get(id);
  if (!ref) refParsed.set(id, (ref = refParseOnce(path, grammar)));
  return ref;
}

function refParseOnce(path: string, grammar: Grammar): Ref {
  const ref: Ref = { f: [], tail: 0, n: "" };
  for (const s of path.split("/").slice(1)) {
    const name = s.replace(/[[\].]/g, "");
    const tail = s.startsWith("[[...")
      ? "rest0"
      : s.startsWith("[...")
        ? grammar === "nuxt"
          ? "rest0"
          : "rest1"
        : s.startsWith("[[")
          ? "opt"
          : 0;
    if (tail) {
      ref.tail = tail;
      ref.n = name;
    } else if (s.startsWith("[")) ref.f.push({ n: name });
    else ref.f.push(encSafe(s));
  }
  return ref;
}

/** A segment in the one encoded form (throws on a malformed escape). */
const enc = (s: string) => encodeURIComponent(decodeURIComponent(s));
const encSafe = (s: string) => {
  try {
    return enc(s);
  } catch {
    return s;
  }
};

function refMatch(t: Ref, url: string[]): Record<string, string | string[]> | undefined {
  if (url.length === 0) return undefined; // the root is reserved
  const k = t.f.length;
  if (url.length < k) return undefined;
  if (t.tail === 0 && url.length !== k) return undefined;
  if (t.tail === "opt" && url.length > k + 1) return undefined;
  if (t.tail === "rest1" && url.length < k + 1) return undefined;
  const out: Record<string, string | string[]> = Object.create(null);
  for (let i = 0; i < k; i++) {
    const s = t.f[i]!;
    if (typeof s === "string") {
      if (s !== encSafe(url[i]!)) return undefined;
    } else out[s.n] = url[i]!;
  }
  if (url.length > k) out[t.n] = t.tail === "opt" ? url[k]! : url.slice(k);
  return out;
}

const refRank = (t: Ref) => [
  ...t.f.map((s) => (typeof s === "string" ? 4 : 3)),
  ...(t.tail === "opt" ? [2] : t.tail ? [0] : []),
  1,
];
/** > 0 when `a` ranks higher. */
function refCompare(a: number[], b: number[]) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

/** A page's record text in a locale (B.1): its value, else its key; none where it is `false`. */
const recordText = (config: Config, key: string, locale: string): string | undefined => {
  const page = config.map[key]!;
  if (page === false) return key;
  const value = page[locale];
  return value === false ? undefined : (value ?? key);
};
/** 5.3, from the text: a page `false` is outside i18n; a locale `false` switches it off there. */
const refOutside = (config: Config, key: string) => config.map[key] === false;
const refEnabled = (config: Config, key: string, locale: string) =>
  recordText(config, key, locale) !== undefined;
/**
 * From the text, not the core's policy: does the PUBLIC URL of `locale` carry a prefix?
 * `prefix-and-default` (5.11) answers as `as-needed`: the default's public URL has none.
 */
const refPrefixed = (config: Config, locale: string) =>
  config.mode === "always" ||
  ((config.mode === "as-needed" || config.mode === "prefix-and-default") &&
    locale !== config.locales[0]);
/** 5.6 from the text: the prefix segment a locale's URL carries (its custom one, else its code). */
const refPrefixText = (config: Config, locale: string) =>
  config.prefixes?.[locale]?.slice(1) ?? locale;
/** 5.6 from the text: the locale a first segment names as a prefix, in any case. */
const refPrefixLocale = (config: Config, segment: string) =>
  config.locales.find((l) => refPrefixText(config, l).toLowerCase() === segment.toLowerCase());
/** Step 4 of 2.4 from the text: an unprefixed non-root path is the default's (`"root"`). */
const refImplied = (config: Config) =>
  (config.mode === "as-needed" || config.mode === "prefix-and-default") &&
  config.redirectOn !== "all";

// ---------------------------------------------------------------------------
// The reference resolver (B1r item 13): the table of routing contract 2.4 and the fixed
// point of design note B.3, written from the text by brute force over the pages, with no
// compiled tables, no `resolveHref`, no `pathOf`. It is the oracle for the lookup steps,
// the canonical owner, the localized text and the winning fixed point.
// ---------------------------------------------------------------------------

type RefHit = { key: string; captures: Record<string, string | string[]> };

/** A prefix-less path as segments: duplicate and one trailing slash dropped; root or malformed → undefined. */
function refSplit(path: string): string[] | undefined {
  if (!path.startsWith("/")) return undefined;
  const segments = path.split("/").filter((x) => x !== "");
  if (!segments.length) return undefined;
  try {
    segments.forEach(enc);
  } catch {
    return undefined;
  }
  return segments;
}

/** The highest-ranked page at `url` among a namespace's templates (`""`: the keys). */
function refWinner(config: Config, ns: string, url: string[]): RefHit | undefined {
  let best: (RefHit & { rank: number[] }) | undefined;
  for (const key of Object.keys(config.map)) {
    const text = ns ? recordText(config, key, ns) : key;
    if (text === undefined) continue; // switched off in `ns`: no record there
    const t = refParse(text, config.grammar);
    const captures = refMatch(t, url);
    if (!captures) continue;
    const rank = refRank(t);
    if (!best || refCompare(rank, best.rank) > 0) best = { key, captures, rank };
  }
  return best && { key: best.key, captures: best.captures };
}

/** A template's text filled with captures (own properties only), literals encoded. */
function refFill(text: string, captures: Record<string, string | string[]>): string {
  const own = (n: string) =>
    Object.prototype.hasOwnProperty.call(captures, n) ? captures[n] : undefined;
  const out: string[] = [];
  for (const s of text.split("/").slice(1)) {
    if (!s.startsWith("[")) out.push(encSafe(s));
    else {
      const v = own(s.replace(/[[\].]/g, ""));
      if (v !== undefined) out.push(typeof v === "string" ? v : v.join("/"));
    }
  }
  return "/" + out.join("/");
}

type Trace = Array<{ hop: "start" | "owner" | "public"; key: string; captures: object }>;
/** Does a path carry a malformed percent-escape (`%ZZ`, a lone `%`)? */
const malformed = (path: string) =>
  path.split("/").some((segment) => {
    try {
      decodeURIComponent(segment);
      return false;
    } catch {
      return true;
    }
  });

/**
 * The reference's own locale selection (B1r2 item 6), from the text: the prefix (any
 * case, the configured spelling), else the detector, else `as-needed`'s default, else the
 * cookie, else under `never` the one locale whose records alone match the path, else the
 * default.
 */
function refSelect(
  config: Config,
  path: string,
  cookie: string | undefined,
  detector: string | undefined,
): { urlLocale?: string; rest: string; locale: string } {
  const { locales, mode } = config;
  const segments = path.split("/");
  const first = segments[1] ?? "";
  const urlLocale = first ? refPrefixLocale(config, first) : undefined;
  const rest = urlLocale ? "/" + segments.slice(2).join("/") : path;
  let slug: string | undefined;
  if (mode === "never" && !detector && !urlLocale && !cookie) {
    const url = refSplit(rest);
    if (url && !refWinner(config, "", url)) {
      const found = locales.filter((l) => refWinner(config, l, url));
      if (found.length === 1) slug = found[0];
    }
  }
  const implied = refImplied(config);
  const locale = detector ?? urlLocale ?? (implied ? locales[0]! : (cookie ?? slug ?? locales[0]!));
  return { urlLocale, rest, locale };
}

/** Hops the reference took (item 15's counters); `trace` records each one. */
const refHops = { owner: 0, public: 0 };

function refResolve(
  config: Config,
  path: string,
  locale: string,
  unprefixed: readonly string[] | undefined,
  render: string,
  trace?: Trace,
  bound = Object.keys(config.map).length,
): (RefHit & { via: 1 | 2 | 3; t: 0 | 1 | 2 }) | undefined {
  const url = refSplit(path);
  if (!url) return undefined;
  let via: 1 | 2 | 3 = 1;
  let hit = refWinner(config, locale, url);
  if (!hit) {
    via = 2;
    hit = refWinner(config, "", url);
  }
  if (!hit && unprefixed?.includes(locale)) {
    via = 3;
    let rank: number[] | undefined;
    for (const other of unprefixed) {
      if (other === locale) continue;
      const h = refWinner(config, other, url);
      if (!h) continue;
      const r = refRank(refParse(recordText(config, h.key, other)!, config.grammar));
      if (!rank || refCompare(r, rank) > 0) [hit, rank] = [h, r];
    }
  }
  if (!hit) {
    const text = "/" + url.map(enc).join("/");
    const owners = Object.keys(config.map).filter(
      (k) =>
        !k.includes("[") &&
        Object.values(config.map[k] || {}).some(
          (v) => typeof v === "string" && !v.includes("[") && refFill(v, {}) === text,
        ),
    );
    if (owners.length !== 1)
      return render !== locale
        ? refResolve(config, path, render, unprefixed, render, trace, bound)
        : undefined;
    hit = { key: owners[0]!, captures: {} };
    via = 3;
  }
  trace?.push({ hop: "start", ...hit });
  // No early exit (B1r2 item 6): both hops are checked every round until neither moves.
  for (let n = 0; n <= bound; n++) {
    if (!hit.key.includes("[")) break;
    const canonical = refSplit(refFill(hit.key, hit.captures));
    const owner = canonical && refWinner(config, "", canonical);
    if (owner && owner.key !== hit.key) {
      hit = owner;
      via = 2;
      refHops.owner++;
      trace?.push({ hop: "owner", ...hit });
    }
    // 5.3: a page outside i18n, or switched off in the render locale, has no public record
    if (refOutside(config, hit.key) || !refEnabled(config, hit.key, render)) break;
    const localized = refSplit(refFill(recordText(config, hit.key, render)!, hit.captures));
    const pub = localized && refWinner(config, render, localized);
    if (!pub || pub.key === hit.key) break;
    hit = pub;
    via = 2;
    refHops.public++;
    trace?.push({ hop: "public", ...hit });
  }
  const t = refOutside(config, hit.key) ? 2 : refEnabled(config, hit.key, render) ? 0 : 1;
  return { ...hit, via, t };
}

/**
 * Stage 5 (5.7) from the text, written apart from the core: unset, as written; else the page's
 * text without its slash, then one `/` under `true` unless its last segment has a dot; the
 * root is `/` without a prefix and the bare prefix (`/de/` under `true`, `/v1.2` with a dot) with one.
 */
const refSlash = (config: Config, text: string, prefix: string) => {
  const ts = config.trailingSlash;
  if (ts === undefined) return prefix + text;
  const page = text.endsWith("/") ? text.slice(0, -1) : text;
  // the bare prefix's slash follows the dot rule too (a dotted prefix, review R2b S2: `/v1.2`)
  if (!page) return prefix ? prefix + (ts && !prefix.includes(".") ? "/" : "") : "/";
  return prefix + page + (ts && !page.split("/").pop()!.includes(".") ? "/" : "");
};

/** Two URLs a request answers alike: they differ in one trailing slash at most (D.1 step 7). */
const sameUrl = (a: string, b: string) => a === b || a + "/" === b || a === b + "/";

/**
 * 5.9 from the request, written apart from the core: the configured status only where the URL
 * alone decides the answer: the locale is the request's prefix and the target keeps a prefix
 * (not a detector, not a reselection), or the default an unprefixed path implies; else 307.
 */
function refCode(
  config: Config,
  urlLocale: string | undefined,
  detector: string | undefined,
  reselected: boolean,
  locale: string,
): number {
  const code = config.redirectStatusCode;
  if (!code || detector || reselected) return 307;
  // (5.11: a kept default's prefix is a prefix the target keeps)
  const prefixed =
    refPrefixed(config, locale) || (config.mode === "prefix-and-default" && urlLocale === locale);
  if (urlLocale) return prefixed ? code : 307;
  return refImplied(config) ? code : 307;
}

/**
 * A URL in a locale under the mode, from the text: the prefix where the mode has one. `kept`:
 * the request carried the default's prefix under `prefix-and-default` (5.11), which stays.
 */
const refUrl = (config: Config, text: string, locale: string, kept = false) =>
  refSlash(
    config,
    text,
    refPrefixed(config, locale) || kept ? `/${refPrefixText(config, locale)}` : "",
  );

/**
 * Does the page have a URL in `l`, from the text: not `false` there, and its localized text,
 * read back in `l`, is the same page and parameters (B1r3).
 */
function refHasUrl(config: Config, hit: RefHit, l: string): boolean {
  const text = recordText(config, hit.key, l);
  if (text === undefined) return false;
  const back = refResolve(config, refFill(text, hit.captures), l, undefined, l);
  return !!back && back.t === 0 && back.key === hit.key && same(back.captures, hit.captures);
}

/**
 * The reference's outcome of a first request (5.3 on top of the 2.4 table): `t: 2` bypassed
 * without a prefix, 404 with one; `t: 1` 404 for a prefix or a detector, else ONE reselection
 * over the same candidates in the same order (`as-needed`: the default only; else the cookie,
 * then the default), a candidate kept only where the page has a URL; none: 404.
 */
function refOutcome(
  config: Config,
  path: string,
  cookie: string | undefined,
  detector: string | undefined,
): string {
  const chosen = refSelect(config, path, cookie, detector);
  if (malformed(chosen.rest)) return `unmapped ${chosen.locale}`;
  const hit = refResolve(
    config,
    chosen.rest,
    chosen.urlLocale ?? chosen.locale,
    config.mode === "never" ? config.locales : undefined,
    chosen.locale,
  );
  if (!hit) return `unmapped ${chosen.locale}`;
  const id = JSON.stringify([hit.key, Object.entries(hit.captures).sort()]);
  if (hit.t === 2) {
    if (chosen.urlLocale) return "404";
    const own = refSlash(config, refFill(hit.key, hit.captures), "");
    return sameUrl(own, chosen.rest)
      ? `bypass ${hit.key}`
      : `307 ${own} [${refCode(config, chosen.urlLocale, detector, false, chosen.locale)}] bypass ${hit.key}`;
  }
  let locale = chosen.locale;
  if (hit.t === 1) {
    if (chosen.urlLocale || detector) return "404";
    const implied = refImplied(config);
    const candidates = implied ? [] : [cookie, ...headerOf(config.locales, cookie)];
    // the page has a URL in the candidate: read back as itself (refHasUrl), and not read as a
    // locale prefix (S2: unprefixed in the candidate with a locale code first)
    const usable = (l: string) => {
      if (!refHasUrl(config, hit, l)) return false;
      const text = refFill(recordText(config, hit.key, l)!, hit.captures);
      const first = text.split("/")[1]!.toLowerCase();
      const unprefixed = !refPrefixed(config, l);
      return !(unprefixed && refPrefixLocale(config, first));
    };
    const found = [...candidates, config.locales[0]].find((l) => l && usable(l));
    if (!found) return "404";
    locale = found;
  }
  // 5.11: the default's prefix the request carries stays (both its URLs answer 200)
  const kept =
    config.mode === "prefix-and-default" &&
    chosen.urlLocale === locale &&
    locale === config.locales[0];
  const want = refUrl(
    config,
    refFill(recordText(config, hit.key, locale)!, hit.captures),
    locale,
    kept,
  );
  const status = sameUrl(want, path) ? 200 : 307;
  const code = refCode(config, chosen.urlLocale, detector, hit.t === 1, locale);
  return `${status} ${status === 307 ? `${want} [${code}]` : ""} ${locale} ${id}${hit.t === 0 ? ` via ${hit.via}` : ""}`;
}

// ---------------------------------------------------------------------------
// The middleware, modelled on design note D.1 (no custom detector; the cookie names
// the locale the browser is in, and is what the redirect writes).
// ---------------------------------------------------------------------------

interface Answer {
  /** 307: any redirect (its HTTP status is `code`) */
  status: 200 | 307 | 404;
  /** 5.9: the HTTP status of a redirect */
  code?: number;
  location?: string;
  /** the page the request resolved to (for a 307: the page it promised); `via` 0: reselected */
  page?: { key: string; captures: Captures; via: number };
  locale: string;
  /** 5.3: the key of the page outside i18n the request bypasses i18n for (a 200) */
  bypass?: string;
}

/** 5.9: the model's status rule, the core's (a plant swaps it). */
// eslint-disable-next-line prefer-const -- a plant swaps it
let statusRule = redirectStatus;

/** The model's ONE reselection (B.4): `ok` is "the page has a URL there"; a plant swaps it. */
// eslint-disable-next-line prefer-const -- a plant swaps it
let reselectOk =
  (c: CompiledPathnames, ref: { key: string; captures: Captures }, routing: RoutingShape) =>
  (l: string) =>
    hasUrl(c, routing, ref, l);

function middleware(
  config: Config,
  c: CompiledPathnames,
  path: string,
  cookie: string | undefined,
  asWritten = false,
  detector?: string,
): Answer {
  const { locales, mode } = config;
  const routing = {
    defaultLocale: locales[0]!,
    localePrefix: mode,
    trailingSlash: config.trailingSlash,
    localePrefixes: config.prefixes,
  };
  const { locale: urlLocale, rest } = splitLocalePrefix(path, locales, config.prefixes);
  // `detector`: the app's own `detectLocale` (Next), which may disagree with the prefix:
  // the path is decoded in the prefix's locale and answered in the detector's.
  // No cookie under `never`: the one locale whose record the path is (`slugLocale`), else
  // the default (the model has no Accept-Language).
  let locale =
    detector ??
    urlLocale ??
    (impliesDefault(mode) && config.redirectOn !== "all"
      ? routing.defaultLocale
      : (cookie ?? slugLocale(c, rest) ?? routing.defaultLocale));
  // How the locale was chosen (5.9): the detector, the prefix, the implied default, else a
  // source.
  const via: LocaleVia = detector
    ? "custom"
    : urlLocale
      ? "path"
      : impliesDefault(mode) && config.redirectOn !== "all"
        ? "implied"
        : "detected";
  // The adapter passes `U` (all locales under `never`) and the core decides (B1r item 3:
  // the amended step 4 applies with a prefix too). `asWritten` models design note D.1 as
  // first written, which withheld `U` from a prefixed request: `/en/a/a/d` then passed
  // through to `/a/a/d`, which step 4 redirected a second time.
  const unprefixed = mode === "never" && !(asWritten && urlLocale) ? locales : undefined;
  // A malformed escape is unmapped and the adapter passes it through: no redirect, no
  // rewrite (B1r2 item 6).
  if (malformed(rest)) return { status: 200, locale };
  const r = resolvePath(c, rest, urlLocale ?? locale, unprefixed, locale);
  // 5.3 (B.4): a page outside i18n is bypassed without a prefix and 404 with one; a page
  // switched off in the locale is 404 for a prefix or a detector, else ONE reselection (the
  // same sources in the same order, the page kept, the path not read again).
  if (r && r.t === 2) {
    if (urlLocale) return { status: 404, locale };
    // at the page's own URL: bypass; else ONE redirect there (the owner of what was named)
    const own = finishUrl({ ...routing, localePrefix: "never" }, pathOf(c, r, locale)!, locale);
    return sameUrl(own, rest)
      ? { status: 200, locale, bypass: r.key }
      : {
          status: 307,
          code: statusRule(via, false, config.redirectStatusCode),
          location: own,
          locale,
          bypass: r.key,
        };
  }
  let page: Answer["page"] =
    r && r.t === 0 ? { key: r.key, captures: r.captures, via: r.via } : undefined;
  if (r && r.t === 1) {
    if (urlLocale || detector) return { status: 404, locale };
    // the adapter's recipe: `ok` = the page has a URL there (`hasUrl`, S2 included)
    const ok = reselectOk(c, r, { ...routing, locales });
    const header = headerText(headerOf(locales, cookie));
    const again = selectLocale(
      {
        locales,
        defaultLocale: routing.defaultLocale,
        localePrefix: mode,
        localePrefixes: config.prefixes,
        localeDetection: {
          order: ["cookie", "accept-language"],
          redirectOn: config.redirectOn ?? "root",
        },
      },
      path,
      // the adapter's reader: the header matched against the candidates it is given (X1)
      (source, candidates = locales) =>
        source === "cookie"
          ? cookie
          : source === "accept-language" && header
            ? resolveAcceptLanguage(header, candidates)
            : undefined,
      mode === "never" ? slugLocale(c, rest) : undefined,
      { ok },
    );
    if (!ok(again.locale)) return { status: 404, locale };
    locale = again.locale;
    page = { key: r.key, captures: r.captures, via: 0 };
  }
  // 5.11: a request that carries the prefix of a locale with both URLs keeps it (`incomingOp`)
  const want = finishUrl(routing, page ? pathOf(c, page, locale)! : rest, locale, {
    op: incomingOp(routing, urlLocale, locale),
  });
  // Both adapters compare ignoring one trailing slash (Next's middleware, Nuxt's C.4): a
  // request with one is answered where it stands (B1r3: the router then sees it).
  if (sameUrl(want, path)) return { status: 200, page, locale };
  // 5.9, after the cookie decision (the adapters' rule, S2 included): a redirect that drops
  // the prefix counts as writing; one that keeps the path's locale prefix writes nothing; any
  // other writes where the cookie differs (a document load in the model).
  const reselected = page?.via === 0;
  // (5.11: a prefix `incomingOp` keeps is not dropped)
  const drops =
    !!urlLocale &&
    prefixUse(mode, locale === routing.defaultLocale) !== 1 &&
    incomingOp(routing, urlLocale, locale) !== 1;
  const keeps = via === "path" && !reselected && !drops;
  const writes = !keeps && !reselected && via !== "implied" && cookie !== locale;
  const code = statusRule(
    reselected ? "detected" : via,
    writes || drops,
    config.redirectStatusCode,
  );
  return { status: 307, code, location: want, page, locale };
}

/** A first response in the reference's words ({@link refOutcome}). */
function outcome(a: Answer): string {
  if (a.bypass)
    return a.status === 307
      ? `307 ${a.location} [${a.code}] bypass ${a.bypass}`
      : `bypass ${a.bypass}`;
  if (a.status === 404) return "404";
  if (!a.page) return `unmapped ${a.locale}`;
  const id = JSON.stringify([a.page.key, Object.entries(a.page.captures).sort()]);
  const status = a.status === 307 ? 307 : 200;
  return `${status} ${status === 307 ? `${a.location} [${a.code}]` : ""} ${a.locale} ${id}${a.page.via ? ` via ${a.page.via}` : ""}`;
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

/** Every URL of 1–4 segments over an alphabet, as segment arrays, plus the root. */
function urls(alphabet: readonly string[], extra: readonly string[] = []): string[][] {
  const out: string[][] = [[]];
  let layer: string[][] = [[]];
  for (let depth = 0; depth < 3; depth++) {
    layer = layer.flatMap((u) => alphabet.map((s) => [...u, s]));
    out.push(...layer);
  }
  // Four segments over a narrower alphabet (three literals, the free value, a locale code):
  // what a tail after three fixed segments needs, at a fifth of the cost.
  const deep = [...alphabet.slice(0, 3), "z", "de"].filter((s, i, a) => a.indexOf(s) === i);
  out.push(
    ...layer
      .filter((u) => u.every((s) => deep.includes(s)))
      .flatMap((u) => deep.map((s) => [...u, s])),
  );
  // Rarer tokens (the other locale codes, the lower-case hex of a readable literal, an
  // encoded slash) in URLs of one and two segments only: the cost stays linear.
  const all = [...alphabet, ...extra];
  for (const s of extra) {
    out.push([s]);
    for (const t of all) out.push([s, t], ...(extra.includes(t) ? [] : [[t, s]]));
  }
  return out;
}

/** A configuration's literals as a browser requests them: encoded, upper-case hex. */
const requestTokens = (config: Config) => {
  const base = literalsOf(config).map((l) => encodeURIComponent(l));
  const lower = base.filter((t) => t.includes("%")).map((t) => t.toLowerCase());
  return { base, lower };
};

const literalsOf = (config: Config) => {
  const set = new Set<string>();
  for (const [key, values] of Object.entries(config.map)) {
    for (const path of [key, ...Object.values(values || {})]) {
      if (typeof path !== "string") continue;
      for (const s of path.split("/").slice(1))
        if (!s.includes("[") && s !== "." && s !== "..") set.add(s);
    }
  }
  return [...set];
};

/** Captures as the routers hand them to a page: each segment percent-decoded. */
const decodeCaptures = (c: Captures): Captures =>
  Object.fromEntries(
    Object.entries(c).map(([k, v]) => [
      k,
      typeof v === "string" ? decodeURIComponent(v) : v.map((x) => decodeURIComponent(x)),
    ]),
  );

const same = (a: Captures, b: Record<string, string | readonly string[]>) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/**
 * Nuxt's vue-router path for a template (`pages/utils.ts` `getRoutePath`, design note B.6):
 * `[name]` → `:name()`, `[[name]]` → `:name?`, `[...name]` → `:name(.*)*`; literals in the
 * one encoded form the core emits. `NUXT_RULES` are the two generation rules of the Nuxt
 * adapter lot (B1r item 12).
 */
function nuxtPath(template: string, unprefixed: boolean, locales: readonly string[]) {
  // (`locales` here: the prefix segments the matcher reads, 5.6: custom prefixes, else codes)
  // Rule 1: a tail at the root matches at least one segment.
  const root = NUXT_RULES && rootTail(template);
  return template
    .split("/")
    .map((s, i) => {
      if (!s.startsWith("[")) return encodeSegment(s);
      const name = s.replace(/[[\].]/g, "");
      if (s.startsWith("[[")) return root ? `:${name}()` : `:${name}?`;
      // The module's own call (`keyToRoutePath`): on an unprefixed record the root catch-all
      // also keeps a locale prefix out of its first segment.
      if (s.startsWith("[..."))
        return NUXT_RULES
          ? `:${name}${catchAllPattern(template, unprefixed ? locales : undefined)}`
          : `:${name}(.*)*`;
      // Rule 2: the first segment of an unprefixed record is never a locale prefix.
      return NUXT_RULES && unprefixed && i === 1
        ? `:${name}(${localeFreeSegment(locales)})`
        : `:${name}()`;
    })
    .join("/");
}

/** R2b B1: the long requests, `LONG_SEGMENTS` segments of each token. */
const LONG_TOKENS = ["a", "z", "de"];
const LONG_SEGMENTS = 24;

/** The two Nuxt generation rules in the model; `false` shows Codex's two cases (item 12). */
let NUXT_RULES = true;

/** The ordinary pages of every app in the gate: outside the map, one with a nested child. */
const ORDINARY = ["/_o", "/_p", "/_p/_c"];
const ORDINARY_REQUESTS = ["/_o", "/_p", "/_p/_c", "/_p/_c/x"];

/** A record of the Nuxt table: `name` is `key@locale` for the map, else the page's own. */
interface VueRoute {
  path: string;
  name: string;
  component: object;
  sensitive?: boolean;
  children?: VueRoute[];
}

/**
 * Nuxt's ONE route table for a configuration (design note C.1–C.3): the index page and the
 * ordinary pages under every prefix the mode has, the map's records cloned per locale with
 * `sensitive: true`. `always`: every locale prefixed; `as-needed`: the default unprefixed,
 * the others prefixed; `never`: unprefixed only, the default's records then every locale
 * whose record differs.
 */
function nuxtTable(config: Config, ordinary: boolean): VueRoute[] {
  const { locales, mode, map } = config;
  const routes: VueRoute[] = [{ path: "/", name: "index", component: {} }];
  // 5.11 (C.1): `prefix-and-default` clones every locale AND keeps the default's unprefixed records
  const prefixes =
    mode === "never"
      ? []
      : mode === "always" || mode === "prefix-and-default"
        ? locales
        : locales.slice(1);
  const unprefixed =
    mode === "never"
      ? locales
      : mode === "as-needed" || mode === "prefix-and-default"
        ? [locales[0]!]
        : [];
  // 5.6: a route's path carries the prefix segment, its name the code
  const seg = (l: string) => refPrefixText(config, l);
  const readable = locales.map(seg);
  for (const l of prefixes) routes.push({ path: `/${seg(l)}`, name: `index|${l}`, component: {} });
  const pages = (prefix: string) =>
    ordinary
      ? [
          { path: `${prefix}/_o`, name: `_o${prefix}`, component: {} },
          {
            path: `${prefix}/_p`,
            name: `_p${prefix}`,
            component: {},
            children: [{ path: "_c", name: `_p_c${prefix}`, component: {} }],
          },
        ]
      : [];
  routes.push(...pages(""));
  for (const l of prefixes) routes.push(...pages(`/${seg(l)}`));
  for (const key of Object.keys(map)) {
    // 5.3: a page outside i18n is ONE route, not cloned (as the map's records: case-sensitive,
    // the two generation rules); a locale `false` gets no route of the page.
    if (map[key] === false) {
      routes.push({
        path: nuxtPath(key, true, readable),
        name: `${key}@out`,
        component: {},
        sensitive: true,
      });
      continue;
    }
    const seen = new Set<string>();
    for (const l of unprefixed) {
      const text = recordText(config, key, l);
      if (text === undefined || seen.has(text)) continue;
      seen.add(text);
      routes.push({
        path: nuxtPath(text, true, readable),
        name: `${key}@${l}@u`,
        component: {},
        sensitive: true,
      });
    }
    for (const l of prefixes) {
      const text = recordText(config, key, l);
      if (text === undefined) continue;
      routes.push({
        path: `/${seg(l)}${nuxtPath(text, false, readable)}`,
        name: `${key}@${l}`,
        component: {},
        sensitive: true,
      });
    }
  }
  return routes;
}

/** A recognized invalid-file-tree error of Next's `getSortedRoutes` (the only skip). */
const NEXT_TREE_ERROR =
  /^(You cannot|Catch-all must be|Optional route parameters|Segment names may not)/;

/**
 * Next's file router for a configuration: every key under `app/[locale]`, the index page
 * (unless a root optional catch-all is the index) and the ordinary pages, in
 * `getSortedRoutes` order; the matcher decodes parameters as Next does. A page outside i18n
 * (5.3) is a file outside `[locale]`, keyed `out:<key>`.
 */
function nextTable(config: Config, ordinary: boolean) {
  const keys = Object.keys(config.map).filter((k) => config.map[k] !== false);
  const outside = Object.keys(config.map).filter((k) => config.map[k] === false);
  const rootIndex = keys.some((k) => /^\/\[\[\.{3}\w+\]\]$/.test(k));
  const files = [
    ...(rootIndex ? [] : ["/[locale]"]),
    ...keys.map((k) => `/[locale]${k}`),
    ...outside,
    ...(ordinary ? ORDINARY.map((o) => `/[locale]${o}`) : []),
  ];
  return getSortedRoutes(files).map((file) => ({
    key:
      file === "/[locale]"
        ? "index"
        : file.startsWith("/[locale]")
          ? file.slice("/[locale]".length)
          : `out:${file}`,
    match: getRouteMatcher(getRouteRegex(file)) as (p: string) => false | Record<string, unknown>,
  }));
}

export interface GateResult {
  configs: number;
  accepted: number;
  requests: number;
  rejectedBy: Record<string, number>;
  rejectedWithDefect: Record<string, number>;
  nextSkipped: number;
  vueChecked: number;
  nextChecked: number;
  roundTrips: number;
  e1: number;
  e2: number;
  /** under `never`: a target whose first segment is a locale code (the named limit) */
  neverLimit: number;
  /** Next: the root answered by a root optional catch-all, the app's index page */
  rootCatchAll: number;
  /** first responses compared with the reference resolver (i) */
  oracleChecked: number;
  /** Next: a captured `_NEXTSEP_…` segment, which Next's matcher strips (named case) */
  nextSep: number;
  /** the leading-locale limit ended on another page than the one promised (named) */
  limitIdentity: number;
  /** identities checked by (j) */
  emitted: number;
  /** vue-router: a catch-all's empty last segment from a trailing slash (named case) */
  vueTrailingEmpty: number;
  /** a malformed escape the core leaves unmapped that vue-router matches as a map param */
  malformedVueParam: number;
  /** ... on which Next's route matcher throws */
  malformedNextThrows: number;
  /** accepted configurations with two pages meeting at different rank in a namespace */
  withRankedIntersection: number;
  /** accepted configurations where some request's fixed point took an owner hop */
  withOwnerHop: number;
  /** ... a public-winner hop */
  withPublicHop: number;
  /** 5.3: accepted configurations with a page or a locale `false` */
  withFalse: number;
  /** first responses: a page outside i18n bypassed, a 404 of 5.3, a reselection */
  bypassed: number;
  /** ... a redirect to the URL of a page outside i18n (its canonical owner) */
  bypassRedirects: number;
  notFound: number;
  reselected: number;
  /** ... to the header source, past the cookie */
  reselectedHeader: number;
  /** accepted configurations with `redirectOn: "all"` */
  withAll: number;
  /** 5.11: accepted `prefix-and-default` configurations; first responses that kept the default's prefix (200) */
  withBoth: number;
  keptPrefix: number;
  /** 5.6: accepted configurations with custom prefixes */
  withPrefixes: number;
  /** (k) identities whose alternates were checked */
  alternates: number;
  /** (l) template hrefs: URLs generated and read back, `""` answers, encoding errors, URLs that S2 drops (read back as a locale prefix) */
  hrefs: number;
  hrefEmpty: number;
  hrefErrors: number;
  hrefLimit: number;
  /** (l) URLs with translated values (5.2) read back as the page with the TRANSLATED params */
  hrefTranslated: number;
  /** (m) identities × locales × ops where hasUrl was compared with pageUrl */
  hasUrlChecked: number;
  /** 5.7: redirect targets and template URLs requested again, under `true` and `false` */
  slashOn: number;
  slashOff: number;
  /** 5.7's dot rule under `true`: a URL whose last segment has a dot, generated and read back */
  slashDot: number;
  /** 5.9 (n): configured statuses checked against every other cookie */
  permanentChecked: number;
  /** (t) follow-ups of a reselection: the cookie kept (no URL in its locale) or recorded */
  cookieKept: number;
  cookieRecorded: number;
  /** (s) hrefs with dot segments formatted and parsed; request paths with them answered */
  dotHrefs: number;
  dotRequests: number;
  /** R2b B1: paths with an empty segment resolved on both routers */
  emptySegments: number;
  /** every distinct route pattern of the Nuxt tables, with a matcher that can stringify it */
  routePatterns: Map<string, RoutePattern>;
  failures: string[];
}

/** Run the gate over a corpus. Exported so the planted-bug runs can call it. */
export function runGate(corpus: readonly Config[]): GateResult {
  const result: GateResult = {
    configs: corpus.length,
    accepted: 0,
    requests: 0,
    rejectedBy: {},
    rejectedWithDefect: {},
    nextSkipped: 0,
    vueChecked: 0,
    nextChecked: 0,
    roundTrips: 0,
    e1: 0,
    e2: 0,
    neverLimit: 0,
    rootCatchAll: 0,
    oracleChecked: 0,
    nextSep: 0,
    limitIdentity: 0,
    emitted: 0,
    vueTrailingEmpty: 0,
    malformedVueParam: 0,
    malformedNextThrows: 0,
    withRankedIntersection: 0,
    withOwnerHop: 0,
    withPublicHop: 0,
    withFalse: 0,
    bypassed: 0,
    bypassRedirects: 0,
    notFound: 0,
    reselected: 0,
    reselectedHeader: 0,
    withAll: 0,
    withBoth: 0,
    keptPrefix: 0,
    withPrefixes: 0,
    alternates: 0,
    hrefs: 0,
    hrefEmpty: 0,
    hrefErrors: 0,
    hrefLimit: 0,
    hrefTranslated: 0,
    hasUrlChecked: 0,
    slashOn: 0,
    slashOff: 0,
    slashDot: 0,
    permanentChecked: 0,
    dotHrefs: 0,
    dotRequests: 0,
    cookieKept: 0,
    cookieRecorded: 0,
    emptySegments: 0,
    routePatterns: new Map(),
    failures: [],
  };
  corpus.forEach((config, index) => {
    const fail = (what: string) => {
      if (result.failures.length < 12) {
        result.failures.push(`seed=${SEED} case=${index} ${JSON.stringify(config)}\n  ${what}`);
      }
    };
    const emptyRest = config.grammar === "nuxt";
    let code: string | undefined;
    let message = "";
    try {
      // 5.6: the prefixes first (the adapters check the options before the map)
      checkLocalePrefixes(config.prefixes, config.locales, "@comvi/gate");
      validatePathnames(config.map, config.locales, "@comvi/gate", {
        emptyRest,
        unprefixed: config.mode === "never" ? config.locales : undefined,
        prefixes: config.prefixes,
      });
    } catch (error) {
      code = (error as { code?: string }).code ?? "unknown";
      message = (error as Error).message;
    }
    if (code) {
      result.rejectedBy[code] = (result.rejectedBy[code] ?? 0) + 1;
      const reason = witness(config, code, message);
      if (!reason)
        fail(
          `rejected with "${code}" (${message}) but the brute-force search finds no reason in the entries it names`,
        );
      // A rejected configuration whose every path parses may still be run: does the
      // model find a real defect in it? (Compilation reads validated input only.)
      const texts = Object.entries(config.map).flatMap(([k, v]) => [
        k,
        ...Object.values(v || {}).filter((x): x is string => typeof x === "string"),
      ]);
      const parses = texts.every(
        (t) => !Array.isArray(parseTemplate(t, emptyRest)) && !/\/\.\.?(\/|$)/.test(t),
      );
      if (!parses) return;
      if (defects(config).length)
        result.rejectedWithDefect[code] = (result.rejectedWithDefect[code] ?? 0) + 1;
      return;
    }
    result.accepted++;
    if (JSON.stringify(config.map).includes("false")) result.withFalse++;
    if (config.redirectOn) result.withAll++;
    if (config.mode === "prefix-and-default") result.withBoth++;
    if (config.prefixes) result.withPrefixes++;
    const hops = { ...refHops };
    const found = defects(config, result);
    if (refHops.owner > hops.owner) result.withOwnerHop++;
    if (refHops.public > hops.public) result.withPublicHop++;
    if (rankedIntersection(config)) result.withRankedIntersection++;
    for (const d of found) fail(d);
  });
  return result;
}

/** Run assertions a–f on one configuration; return what failed. */
function defects(config: Config, result?: GateResult): string[] {
  const out: string[] = [];
  const { locales, mode, grammar } = config;
  const emptyRest = grammar === "nuxt";
  const c = compilePathnames(config.map as PathnamesMap, emptyRest)!;
  const capped = routingWork.capped;
  const tokens = requestTokens(config);
  const alphabet = [...tokens.base, "z", "de"];
  // `_NEXTSEP_z`: Next's matcher strips a leading `_NEXTSEP_` from a captured value (named case).
  const all = urls(alphabet, [
    ...locales.filter((l) => l !== "de"),
    ...tokens.lower,
    "a%2Fb",
    "_NEXTSEP_z",
    // malformed escapes: unmapped, passed through (named, counted router behaviour)
    "%ZZ",
    "5%",
    // every locale code in other cases, as a segment and (first) as a prefix (B1r2 item 5)
    ...locales.flatMap((l) => [l.toUpperCase(), l[0]!.toUpperCase() + l.slice(1)]),
    // 5.6: each custom prefix, as written and upper-case
    ...Object.values(config.prefixes ?? {}).flatMap((p) => [p.slice(1), p.slice(1).toUpperCase()]),
  ]);
  const keys = Object.keys(config.map);
  const requestPaths = [
    ...all.map((u) => "/" + u.join("/")),
    // a trailing slash on the short URLs
    ...all.filter((u) => u.length && u.length <= 2).map((u) => "/" + u.join("/") + "/"),
    // R2b B1: long paths (with empty segments: the router stream below)
    ...LONG_TOKENS.map((t) => "/" + Array.from({ length: LONG_SEGMENTS }, () => t).join("/")),
    ...ORDINARY_REQUESTS,
  ];
  const refs = new Map<string, Ref>();
  const refOf = (t: string) => {
    let r = refs.get(t);
    if (!r) refs.set(t, (r = refParse(t, grammar)));
    return r;
  };
  const checked = new Set<string>();

  // The ordinary pages join the tables only where they meet no record of the map (one
  // that does would be listed by the Nuxt module, and must be listed in Next).
  const ordinary = ORDINARY.every((o) => {
    const u = o.split("/").slice(1);
    return keys.every((k) =>
      [k, ...Object.values(config.map[k] || {})].every(
        (t) => typeof t !== "string" || !refMatch(refOf(t), u),
      ),
    );
  });
  const vueRoutes = emptyRest ? nuxtTable(config, ordinary) : undefined;
  const vueMatchers =
    vueRoutes &&
    ([
      ["5", createRouterMatcher5(vueRoutes as never, {}), START5],
      ["4", createRouterMatcher4(vueRoutes as never, {}), START4],
    ] as const);
  // R2b B1, the router stream: paths with an empty segment (last, inner, first; short and
  // long), the requests that made an unprefixed root catch-all backtrack exponentially. The
  // middleware collapses `//` (its own tests); the router runs first, on the raw path, so
  // both routers must give the same answer, and an unprefixed record never reads a locale
  // prefix as its first segment.
  if (vueMatchers) {
    const empties = [
      ...all.filter((u) => u.length && u.length <= 2).map((u) => "/" + u.join("/") + "//"),
      ...all.filter((u) => u.length === 2).map((u) => "/" + u.join("//")),
      ...alphabet.map((t) => "//" + t),
      ...LONG_TOKENS.flatMap((t) => {
        const long = "/" + Array.from({ length: LONG_SEGMENTS }, () => t).join("/");
        return [long + "//", long.replace(/\/([^/]*)$/, "//$1"), "//" + long.slice(1)];
      }),
    ];
    for (const prefix of ["", ...locales.map((l) => "/" + refPrefixText(config, l))])
      for (const path of empties.map((e) => prefix + e)) {
        const [a, b] = vueMatchers.map(([, matcher, start]) => {
          const hit = matcher.resolve({ path }, start as never);
          return {
            name: hit.name === undefined ? undefined : String(hit.name),
            params: hit.params,
          };
        });
        if (result) result.emptySegments++;
        if (JSON.stringify(a) !== JSON.stringify(b))
          out.push(
            `(d, empty segment) ${path}: vue-router 5 ${JSON.stringify(a)}, 4 ${JSON.stringify(b)}`,
          );
        // an unprefixed record (of the map, or outside i18n) never reads a prefix
        if (/@(u|out)$/.test(a!.name ?? "") && refPrefixLocale(config, path.split("/")[1]!))
          out.push(`(d, empty segment) ${path}: ${a!.name} reads ${JSON.stringify(a!.params)}`);
      }
  }
  // Every record's compiled pattern, once per router and source, for the counted-work check.
  if (vueMatchers && result)
    for (const [version, matcher, start] of vueMatchers)
      for (const p of routePatterns(version, matcher, start))
        if (!result.routePatterns.has(p.id)) result.routePatterns.set(p.id, p);

  // Next: the file router; only a recognized invalid file tree is skipped.
  let nextOrder: ReturnType<typeof nextTable> | undefined;
  if (!emptyRest) {
    try {
      nextOrder = nextTable(config, ordinary);
    } catch (error) {
      if (!NEXT_TREE_ERROR.test((error as Error).message)) throw error;
      if (result) result.nextSkipped++;
    }
  }

  // Under `never` also a first visit without a cookie: the slug's locale (`slugLocale`).
  for (const cookie of mode === "never" ? [...locales, undefined] : locales) {
    // A detector that disagrees with the prefix `/${cookie}` of the second request.
    const other = cookie && locales[(locales.indexOf(cookie) + 1) % locales.length]!;
    for (const rest of requestPaths) {
      const prefixedPath = `/${cookie && refPrefixText(config, cookie)}${rest === "/" ? "" : rest}`;
      for (const [path, detector] of (cookie
        ? ([
            [rest, undefined],
            [prefixedPath, undefined],
            [prefixedPath, other],
          ] as const)
        : ([[rest, undefined]] as const)
      ).concat(
        // the locale's home with a trailing slash, `/de/` (B1r3: the root tail must not take it)
        cookie && rest === "/"
          ? ([[`/${refPrefixText(config, cookie)}/`, undefined]] as const)
          : [],
      )) {
        if (result) result.requests++;
        const first = middleware(config, c, path, cookie, false, detector);
        // The lookup-step oracle: the outcome, locale, key, params and `via` of the first
        // response. The reference selects the locale itself (its own prefix split and slug
        // locale) and decides 5.3 itself (bypass, 404, the one reselection).
        const expected = refOutcome(config, path, cookie, detector);
        if (result) result.oracleChecked++;
        const got = outcome(first);
        if (got !== expected)
          out.push(
            `(i) ${path} [cookie ${cookie}${detector ? `, detector ${detector}` : ""}] is ${got}; the reference says ${expected}`,
          );
        if (result) {
          if (first.bypass) result[first.status === 307 ? "bypassRedirects" : "bypassed"]++;
          if (first.status === 404) result.notFound++;
          if (first.page?.via === 0) {
            result.reselected++;
            // reselected to the Accept-Language source, past the cookie's switched-off locale
            if (first.locale !== cookie && first.locale !== locales[0]) result.reselectedHeader++;
          }
        }
        // (t) owner 02.12.2026: the document request that FOLLOWS a reselection (its URL names
        // the reselected locale; the visitor still holds `cookie`) records that locale only
        // where the page has a URL in the cookie's locale. The model's decision (the core's
        // recordsLocale, what both adapters call) against the reference's, from the text.
        if (first.page && first.page.via === 0 && first.locale !== cookie) {
          const model = recordsLocale(
            c,
            {
              locales,
              defaultLocale: locales[0]!,
              localePrefix: mode,
              localePrefixes: config.prefixes,
              trailingSlash: config.trailingSlash,
            },
            first.page,
            first.locale,
            cookie,
          );
          // the reference: no cookie records; else the page has a URL in the cookie's locale
          const reference = cookie === undefined || refHasUrl(config, first.page as RefHit, cookie);
          if (model !== reference)
            out.push(
              `(t) after ${path} [cookie ${cookie}] reselected ${first.locale}: the follow-up ${model ? "records" : "keeps"}; the reference ${reference ? "records" : "keeps"}`,
            );
          if (result) result[model ? "cookieRecorded" : "cookieKept"]++;
        }
        // (n) 5.9: a configured (permanent) status only for a target that is a function of the
        // URL alone: every other cookie gets the same redirect with the same status.
        if (first.status === 307 && first.code !== 307 && !detector) {
          if (result) result.permanentChecked++;
          for (const other of [...locales, undefined]) {
            const again = middleware(config, c, path, other);
            if (again.location !== first.location || again.code !== first.code)
              out.push(
                `(n) ${path} [cookie ${cookie}] is ${first.code} to ${first.location}, but with cookie ${other} it is ${outcome(again)}`,
              );
          }
        }
        if (first.status === 404) continue;
        if (first.status === 200) {
          if (
            result &&
            mode === "prefix-and-default" &&
            first.page &&
            cookie === locales[0] &&
            path === prefixedPath
          )
            result.keptPrefix++;
          routers(path, first);
          continue;
        }
        const want = first.location!;
        // The target carries no prefix and its first segment is a locale code.
        const prefixed = refPrefixed(config, first.locale);
        // (in any case: the prefix is read case-insensitively, B1r2 item 5)
        if (!prefixed && refPrefixLocale(config, want.split("/")[1]!)) {
          // The NAMED LEADING-LOCALE LIMIT (B1r item 10, B1r2 item 7): the target begins with
          // a locale code and its locale has no prefix, so the next request reads that code
          // as a prefix (`never`: `/en/en/q`; `as-needed`: E2, `/[category]` = `de`). Each
          // response removes one; a path that begins with k locale codes ends, within k
          // redirects, on the page its URL names without the code, which may differ from
          // the identity the first response promised: counted, never skipped silently.
          let k = 0;
          // (an empty segment is no segment: the middleware reads `//` as `/`)
          for (const segment of path.split("/").slice(1).filter(Boolean)) {
            if (!refPrefixLocale(config, segment)) break;
            k++;
          }
          const chain = [path, want];
          let at = middleware(config, c, want, first.locale, false, detector);
          while (at.status === 307 && chain.length <= k + 1) {
            chain.push(at.location!);
            at = middleware(config, c, at.location!, at.locale, false, detector);
          }
          // (the page its URL names without the code may be switched off there: a 404 ends it)
          if (at.status === 307 || chain.length - 1 > k)
            out.push(
              `(a, leading-locale limit) ${path} [cookie ${cookie}${detector ? `, detector ${detector}` : ""}] -> ${chain.slice(1).join(" -> ")}: more than ${k} redirect(s) for ${k} leading locale code(s)`,
            );
          const promised = first.page;
          if (
            promised &&
            (!at.page || at.page.key !== promised.key || !same(at.page.captures, promised.captures))
          ) {
            if (result) result.limitIdentity++;
          }
          if (result) {
            if (mode === "never") result.neverLimit++;
            else result.e2++;
          }
          continue;
        }
        const second = middleware(config, c, want, first.locale, false, detector);
        if (result && config.trailingSlash !== undefined)
          result[config.trailingSlash ? "slashOn" : "slashOff"]++;
        if (result && config.trailingSlash === true && want.split("/").pop()!.includes("."))
          result.slashDot++;
        if (second.status !== 200) {
          out.push(
            `(a) ${path} [cookie ${cookie}${detector ? `, detector ${detector}` : ""}] -> 307 ${want} -> 307 ${second.location}: a second redirect`,
          );
          continue;
        }
        const promised = first.page;
        if (
          promised &&
          (!second.page ||
            second.page.key !== promised.key ||
            !same(second.page.captures, promised.captures) ||
            second.page.via !== 1)
        ) {
          out.push(
            `(c) ${path} [cookie ${cookie}] resolved ${JSON.stringify(promised)}, but ${want} renders ${JSON.stringify(second.page)}`,
          );
          continue;
        }
        routers(want, second);
      }
    }
  }

  /**
   * (d), (e) on a TERMINAL response (a 200, first or after the redirect): the real routers
   * at that URL give the page the matcher answered, with the same parameters; for an
   * unmapped answer, no record of the map.
   */
  function routers(url: string, answer: Answer) {
    const page = answer.page;
    // (k) a page is never rendered in a locale where it is `false`, nor is a page outside i18n
    if (page && (!refEnabled(config, page.key, answer.locale) || refOutside(config, page.key)))
      out.push(
        `(k) ${url} renders ${JSON.stringify(page)} in ${answer.locale}, where it is \`false\``,
      );
    const identity = page
      ? JSON.stringify([page.key, Object.entries(page.captures).sort()])
      : answer.bypass
        ? `bypass ${answer.bypass}`
        : "-";
    const dedup = `${answer.locale}|${url}|${identity}`;
    if (checked.has(dedup)) return;
    checked.add(dedup);
    const rest = splitLocalePrefix(url, locales, config.prefixes).rest;
    if (malformed(url)) {
      // Named cases (B1r2 item 6): the core answers unmapped; vue-router matches the raw
      // `%ZZ` as a parameter, Next's route matcher throws on it. So an adapter must pass
      // such a request through untouched.
      if (vueMatchers) {
        const hit = vueMatchers[0][1].resolve({ path: url }, vueMatchers[0][2] as never);
        if (hit.name !== undefined && String(hit.name).includes("@") && result)
          result.malformedVueParam++;
      }
      if (nextOrder) {
        const internal = `/${answer.locale}${rest === "/" ? "" : rest}`;
        try {
          nextOrder.find((route) => route.match(internal));
        } catch {
          if (result) result.malformedNextThrows++;
        }
      }
      return;
    }
    // A page outside i18n (5.3): the request goes as written; both routers render that page
    // with the parameters its key reads from the path.
    const out_ = answer.bypass;
    const outCaptures = out_
      ? (refMatch(refOf(out_), refSplit(url) ?? []) as Captures | undefined)
      : undefined;
    const decoded = page
      ? decodeCaptures(page.captures)
      : outCaptures && decodeCaptures(outCaptures);
    // (d) vue-router: Nuxt's one table at the URL itself (its matcher hands back the
    // segments as written; the router decodes them later)
    if (vueMatchers) {
      for (const [version, matcher, start] of vueMatchers) {
        const hit = matcher.resolve({ path: url }, start as never);
        const name = hit.name === undefined ? undefined : String(hit.name);
        const params = Object.fromEntries(
          Object.entries(hit.params).filter(
            ([, v]) => v !== "" && !(Array.isArray(v) && !v.length),
          ),
        );
        if (result) result.vueChecked++;
        // Named case (B1r3): Nuxt's catch-all `(.*)*` gives a trailing slash an empty last
        // segment (`/docs/a/` → `["a", ""]`), the same page; the core reads `["a"]`.
        const trimmed = Object.fromEntries(
          Object.entries(params).map(([k, v]) => [
            k,
            Array.isArray(v) && v.length > 1 && v[v.length - 1] === "" ? v.slice(0, -1) : v,
          ]),
        );
        const trailingEmpty =
          !!page &&
          name?.split("@")[0] === page.key &&
          !same(page.captures, params as never) &&
          same(page.captures, trimmed as never);
        if (trailingEmpty && result) result.vueTrailingEmpty++;
        const ok = out_
          ? name === `${out_}@out` &&
            (same(outCaptures!, params as never) || same(outCaptures!, trimmed as never))
          : page
            ? name?.split("@")[0] === page.key &&
              (same(page.captures, params as never) || trailingEmpty)
            : name === undefined || !name.includes("@");
        if (!ok)
          out.push(
            `(d) vue-router ${version} at ${url} (${answer.locale}) picks ${name} ${JSON.stringify(hit.params)}; the matcher answered ${page ? JSON.stringify(page) : "unmapped"}`,
          );
      }
    }
    // (e) Next: the internal path `/${locale}${canonical}` (unmapped: the request's rest)
    if (nextOrder) {
      const canonical = page ? canonicalOf(c, page) : rest;
      // a bypassed request reaches Next's router as written (no rewrite)
      const internal = out_ ? url : `/${answer.locale}${canonical === "/" ? "" : canonical}`;
      let params: Record<string, unknown> = {};
      const hit = nextOrder.find((route) => {
        const m = route.match(internal);
        if (m) params = m;
        return m;
      });
      const { locale: dispatched, ...captures } = params;
      for (const k of Object.keys(captures)) if (captures[k] === undefined) delete captures[k];
      if (result) result.nextChecked++;
      // The root is never in the map (design note A.1 step 0); a Next app whose root
      // optional catch-all `/[[...x]]` is its index page renders it there, params absent.
      const rootIndex =
        !page && canonical === "/" && hit !== undefined && /^\/\[\[\.{3}\w+\]\]$/.test(hit.key);
      if (rootIndex && result) result.rootCatchAll++;
      // Named case: Next's own matcher removes a leading `_NEXTSEP_` from a captured
      // segment (`/en/p/_NEXTSEP_q` → `"q"`), with or without Comvi.
      const nextSep =
        decoded !== undefined &&
        hit?.key === (page ? page.key : `out:${out_}`) &&
        !same(decoded, captures as never) &&
        same(JSON.parse(JSON.stringify(decoded).replace(/"_NEXTSEP_/g, '"')), captures as never);
      if (nextSep && result) result.nextSep++;
      const ok = out_
        ? hit?.key === `out:${out_}` && (same(decoded!, captures as never) || nextSep)
        : page
          ? hit?.key === page.key &&
            dispatched === answer.locale &&
            (same(decoded!, captures as never) || nextSep)
          : !hit || !keys.includes(hit.key) || rootIndex;
      if (!ok)
        out.push(
          `(e) Next at ${internal} picks ${hit?.key} ${JSON.stringify(params)}; the matcher answered ${page ? JSON.stringify(page) : "unmapped"}`,
        );
    }
  }

  // (f) round trip: every identity whose canonical owner (by the reference) is itself.
  for (const u of all) {
    // (a malformed escape is no identity: it is unmapped by rule, see `routers`)
    if (!u.length || malformed("/" + u.join("/"))) continue;
    const owner = refWinner(config, "", u);
    if (!owner) continue;
    const { key, captures } = owner;
    // (k) alternates: a locale where the page is `false` is never one of them; a page outside
    // i18n has none
    const alt = alternatesOf(
      c,
      { defaultLocale: locales[0]!, localePrefix: mode, locales, localePrefixes: config.prefixes },
      { key, captures },
      locales[0]!,
      true,
    );
    if (result) result.alternates++;
    const listed = Object.keys(alt.languages ?? {}).filter((l) => l !== "x-default");
    if (
      (refOutside(config, key) && Object.keys(alt).length) ||
      listed.some((l) => !refEnabled(config, key, l))
    )
      out.push(
        `(k) the alternates of ${key} ${JSON.stringify(captures)} are ${JSON.stringify(alt)}`,
      );
    for (const locale of locales) {
      if (result) result.roundTrips++;
      // hasUrl is pageUrl(...) !== "" without values, for every operation (review: hasUrl)
      const R = {
        defaultLocale: locales[0]!,
        localePrefix: mode,
        locales,
        localePrefixes: config.prefixes,
      };
      for (const op of [0, 1, 2] as const) {
        if (result) result.hasUrlChecked++;
        const yes = hasUrl(c, R, { key, captures }, locale, op);
        if (yes !== (pageUrl(c, R, { key, captures }, locale, { op }) !== ""))
          out.push(
            `(m) hasUrl ${key} ${JSON.stringify(captures)} in ${locale} op ${op} is ${yes}; pageUrl disagrees`,
          );
      }
      // The localized text, from the reference; the core's `pathOf` must agree.
      const text = recordText(config, key, locale);
      if (text === undefined) {
        // switched off in this locale: no path, no URL
        if (
          pathOf(c, { key, captures }, locale) !== undefined ||
          pathIn(c, { key, captures }, locale) !== undefined
        )
          out.push(`(f) ${key} is \`false\` in ${locale}, but the core has a path for it`);
        continue;
      }
      const localized = refFill(text, captures);
      const core = pathOf(c, { key, captures }, locale);
      if (core !== localized) {
        out.push(
          `(f) pathOf ${key} ${JSON.stringify(captures)} in ${locale} is ${core}; the reference says ${localized}`,
        );
        continue;
      }
      const back = resolvePath(c, localized, locale);
      if (refOutside(config, key)) {
        // a page outside i18n: its key path, read back as itself (t 2), unless another page's
        // higher-ranked record in this locale takes that URL (E1): then it has none there
        const fixed = refResolve(config, localized, locale, undefined, locale);
        const itself = !!fixed && fixed.t === 2 && fixed.key === key;
        if (
          itself !== (!!back && back.t === 2 && back.key === key) ||
          pathIn(c, { key, captures }, locale) !== (itself ? localized : undefined)
        )
          out.push(
            `(f) ${key} ${JSON.stringify(captures)} is outside i18n; ${localized} in ${locale} reads back as ${JSON.stringify(back)}; the reference says ${JSON.stringify(fixed)}`,
          );
        continue;
      }
      // (t 1 / t 2 too: an E1 whose fixed point is switched off here or outside i18n)
      const got = back && {
        key: back.key,
        captures: back.captures,
        via: back.t === 0 ? back.via : 0,
      };
      // (j) every emitted URL (alternates, switch links: `pathIn`) is the same page in its
      // locale; a page whose URL there is another page's emits none (B1r3).
      const itself = !!got && got.key === key && same(got.captures, captures);
      const emitted = pathIn(c, { key, captures }, locale);
      if (result) result.emitted++;
      if ((emitted !== undefined) !== itself || (emitted !== undefined && emitted !== localized))
        out.push(
          `(j) ${key} ${JSON.stringify(captures)} in ${locale}: pathIn gives ${emitted}, but ${localized} reads back as ${JSON.stringify(got)}`,
        );
      if (got && got.key === key && same(got.captures, captures) && got.via === 1) continue;
      // E1, by its own definition: a higher-ranked record of another page matches; and the
      // answer is then the ACTUAL winning fixed point (the reference's).
      const segments = refSplit(localized);
      const mine = refRank(refOf(text));
      const e1 =
        !!segments &&
        keys.some((other) => {
          if (other === key) return false;
          const text = recordText(config, other, locale);
          if (text === undefined) return false;
          const t = refOf(text);
          return refMatch(t, segments!) !== undefined && refCompare(refRank(t), mine) > 0;
        });
      const fixed = refResolve(config, localized, locale, undefined, locale);
      if (e1 && got && fixed && got.key === fixed.key && same(got.captures, fixed.captures)) {
        if (result) result.e1++;
        continue;
      }
      out.push(
        `(f) ${key} ${JSON.stringify(captures)} in ${locale} is ${localized}, read back as ${JSON.stringify(got)}${e1 ? `; E1, the fixed point is ${JSON.stringify(fixed)}` : ""}`,
      );
    }
  }

  // (l) template hrefs (5.5): (key, decoded params) → the core's captures, checked against the
  // reference's own encoder, and each locale's URL, `""` exactly where the reference finds no
  // URL; a URL is requested and must render the same identity in that locale.
  const routing = {
    defaultLocale: locales[0]!,
    localePrefix: mode,
    locales,
    trailingSlash: config.trailingSlash,
    localePrefixes: config.prefixes,
  };
  for (const key of keys) {
    const t = refOf(key);
    const names = t.f.flatMap((x) => (typeof x === "string" ? [] : [x.n]));
    for (let i = 0; i < HREF_SCALARS.length; i++) {
      const params: Record<string, string | string[]> = {};
      names.forEach((n, j) => (params[n] = HREF_SCALARS[(i + j) % HREF_SCALARS.length]!));
      if (t.tail)
        params[t.n] =
          t.tail === "opt"
            ? HREF_SCALARS[(i + 3) % HREF_SCALARS.length]!
            : HREF_LISTS[i % HREF_LISTS.length]!;
      const want = refEncode(t, params);
      let ref: { key: string; captures: Captures } | undefined;
      let code: string | undefined;
      try {
        ref = templateRef(c, key, params);
      } catch (error) {
        code = (error as { code?: string }).code ?? String(error);
      }
      if (typeof want === "string" ? code !== want : !ref || !same(ref.captures, want)) {
        out.push(
          `(l) templateRef ${key} ${JSON.stringify(params)} gives ${code ?? JSON.stringify(ref!.captures)}; the reference says ${JSON.stringify(want)}`,
        );
        continue;
      }
      if (!ref) {
        if (result) result.hrefErrors++;
        continue;
      }
      const hit = { key, captures: want as Record<string, string | string[]> };
      // Translated values (5.2): the second locale renames the first fixed parameter. The
      // reference merges by name and encodes once itself; an empty value, `.` or `..` is the
      // error it must be.
      const runs: Array<[LocaleParams | undefined, (l: string) => RefHit | string]> = [
        [undefined, () => hit],
      ];
      if (names.length) {
        const n = names[0]!;
        const v = HREF_SCALARS[(i + 5) % HREF_SCALARS.length]!;
        const L = locales[1]!;
        runs.push([
          { [L]: { [n]: v } },
          (l) =>
            l !== L
              ? hit
              : v === ""
                ? "param_missing"
                : v === "." || v === ".."
                  ? "param_value"
                  : { key, captures: { ...hit.captures, [n]: encodeURIComponent(v) } },
        ]);
      }
      for (const [values, hitIn] of runs) {
        for (const locale of locales) {
          const h = hitIn(locale);
          let url: string | undefined;
          let thrown: string | undefined;
          try {
            url = pageUrl(c, routing, ref, locale, values ? { values } : {});
          } catch (error) {
            thrown = (error as { code?: string }).code ?? String(error);
          }
          if (typeof h === "string" || thrown) {
            if (thrown !== h)
              out.push(
                `(l) ${key} ${JSON.stringify(params)} values ${JSON.stringify(values)} in ${locale}: pageUrl throws ${thrown}; the reference says ${typeof h === "string" ? h : "no error"}`,
              );
            else if (result) result.hrefErrors++;
            continue;
          }
          // S2, from the text: a URL without a prefix whose first segment is a locale code (any
          // case) is read back as that prefix, so the identity has no URL there
          const unprefixed = refOutside(config, key) || !refPrefixed(config, locale);
          let expected = refHrefUrl(config, h, locale);
          const first = expected.split("/")[1]?.toLowerCase();
          if (expected && unprefixed && first !== undefined && refPrefixLocale(config, first)) {
            expected = "";
            if (result) result.hrefLimit++;
          }
          if (url !== expected) {
            out.push(
              `(l) ${key} ${JSON.stringify(params)} values ${JSON.stringify(values)} in ${locale}: pageUrl gives "${url}"; the reference says "${expected}"`,
            );
            continue;
          }
          if (!url) {
            if (result) result.hrefEmpty++;
            continue;
          }
          if (result) result[values ? "hrefTranslated" : "hrefs"]++;
          if (!values && !hasUrl(c, routing, ref, locale))
            out.push(
              `(m) hasUrl ${key} ${JSON.stringify(params)} in ${locale} is false; pageUrl gives ${url}`,
            );
          const back = middleware(config, c, url, locale);
          if (result && config.trailingSlash !== undefined)
            result[config.trailingSlash ? "slashOn" : "slashOff"]++;
          if (result && config.trailingSlash === true && url.split("/").pop()!.includes("."))
            result.slashDot++;
          const ok = refOutside(config, key)
            ? back.bypass === key
            : back.status === 200 &&
              back.locale === locale &&
              back.page?.key === key &&
              same(back.page.captures, h.captures);
          if (!ok)
            out.push(
              `(l) ${key} ${JSON.stringify(params)} values ${JSON.stringify(values)} in ${locale} is ${url}, which answers ${outcome(back)}`,
            );
        }
      }
    }
  }

  // (h) under `never` one unprefixed URL is one page: after at most one redirect, the page
  // is the same whatever the cookie says (B1r item 4).
  if (mode === "never") {
    for (const u of all) {
      if (!u.length) continue;
      const path = "/" + u.join("/");
      const pages = locales.map((cookie) => {
        const first = middleware(config, c, path, cookie);
        const end =
          first.status !== 307 ? first : middleware(config, c, first.location!, first.locale);
        return end.page
          ? JSON.stringify([end.page.key, Object.entries(end.page.captures).sort()])
          : end.bypass
            ? `bypass ${end.bypass}`
            : end.status === 404
              ? "404"
              : "none";
      });
      if (new Set(pages).size > 1)
        out.push(
          `(h) ${path} under never is ${locales.map((l, i) => `${pages[i]} [cookie ${l}]`).join(", ")}`,
        );
    }
  }

  // (s) URL safety with dot segments (D.5): parsed, never compared as text.
  const shape: RoutingShape = {
    defaultLocale: locales[0]!,
    locales,
    localePrefix: mode,
    trailingSlash: config.trailingSlash,
    localePrefixes: config.prefixes,
  };
  const around = [tokens.base[0] ?? "z", "z", ...locales.map((l) => refPrefixText(config, l))];
  const dotHrefs = DOTS.flatMap((d) => [
    `/${d}//evil.test`,
    ...around.flatMap((t) => [
      `/${t}/${d}//evil.test`,
      `/${t}/${d}/${d}//evil.test`,
      `/${t}/${d}`,
      `/${d}/${t}`,
    ]),
  ]);
  for (const href of dotHrefs) {
    // the reference reading of the href: the browser's (a URL parser), the leading run one `/`
    const read = new URL(href, GATE_BASE).pathname.replace(/^\/+/, "/");
    const target = c && resolveHref(c, read);
    const outside = !!target && refOutside(config, target.key);
    for (const locale of locales)
      for (const op of [0, 1, 2] as const) {
        const url = formatUrl(c, shape, href, locale, { op });
        if (!url) continue;
        if (result) result.dotHrefs++;
        const on = !outside && ((op === 1 && mode !== "never") || refPrefixed(config, locale));
        const bad = dotUnsafe(url, on ? "/" + refPrefixText(config, locale) : undefined);
        if (bad) out.push(`(s) formatUrl(${JSON.stringify(href)}, ${locale}, op ${op}): ${bad}`);
      }
  }
  for (const path of dotHrefs) {
    const answer = middleware(config, c, path, locales[1]);
    if (result) result.dotRequests++;
    const bad = answer.location && dotUnsafe(answer.location);
    if (bad) out.push(`(s) the request ${path}: ${bad}`);
  }

  if (routingWork.capped !== capped)
    out.push(`(b) the fixed point reached its hop bound ${routingWork.capped - capped} time(s)`);
  return out;
}

/** (s): dot segments in every spelling a URL parser reads as one. */
const DOTS = [".", "..", "%2e", "%2E%2e", ".%2E", "%2e."];
const GATE_BASE = "https://gate.test";

/** (s): what an emitted URL must be, parsed against a base (the D.5 invariants). */
function dotUnsafe(emitted: string, prefix?: string): string | undefined {
  const url = new URL(emitted, GATE_BASE + "/x/y/");
  if (url.origin !== GATE_BASE) return `${emitted} leaves the origin`;
  if (!/^\/(?!\/)/.test(url.pathname))
    return `${emitted}: the pathname ${url.pathname} starts with //`;
  if (prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + "/"))
    return `${emitted}: the pathname ${url.pathname} leaves the prefix ${prefix}`;
}

/** Decoded parameter values the template-href check (l) draws from: a slash, a percent sign,
 * readable text, a locale code, a space, dot segments, the empty value, literals of the map. */
const HREF_SCALARS = ["a", "a/b", "100%", "ü", "de", "x y", ".", "..", "", "c", "v1.2"];
const HREF_LISTS = [["a"], ["a/b", "c"], [], ["."], ["a", ""], ["b", "c"], ["de", "x"]];

/**
 * The reference encoder (independent of the core): each decoded value one segment,
 * `encodeURIComponent` once; a missing required value, `.`/`..`/an empty element, a list
 * for a single parameter: the error code the core must throw. In the core's order: the fixed
 * parameters, then the tail.
 */
function refEncode(
  t: Ref,
  params: Record<string, string | string[]>,
): Record<string, string | string[]> | string {
  const out: Record<string, string | string[]> = Object.create(null);
  const slots: Array<[string, Ref["tail"]]> = t.f.flatMap((x) =>
    typeof x === "string" ? [] : [[x.n, 0] as [string, Ref["tail"]]],
  );
  if (t.tail) slots.push([t.n, t.tail]);
  for (const [n, kind] of slots) {
    const v = params[n];
    const empty = v === undefined || v === "" || (Array.isArray(v) && !v.length);
    if (empty) {
      if (kind === 0 || kind === "rest1") return "param_missing";
      continue;
    }
    const list = kind === "rest0" || kind === "rest1";
    if (Array.isArray(v) !== list) return "param_kind";
    const parts = Array.isArray(v) ? v : [v];
    if (parts.some((x) => x === "" || x === "." || x === "..")) return "param_value";
    out[n] = list ? parts.map((x) => encodeURIComponent(x)) : encodeURIComponent(v as string);
  }
  return out;
}

/**
 * The URL of an identity in a locale, from the text, or `""`: it must be its own canonical
 * owner among the keys; a page outside i18n then has its key path, unprefixed, where reading
 * that path in the locale gives the page (t 2); any other page has a URL where
 * {@link refHasUrl} says so, prefixed by the mode.
 */
function refHrefUrl(config: Config, hit: RefHit, locale: string): string {
  const canonical = refSplit(refFill(hit.key, hit.captures));
  const owner = canonical && refWinner(config, "", canonical);
  if (!owner || owner.key !== hit.key || !same(owner.captures, hit.captures)) return "";
  if (refOutside(config, hit.key)) {
    const path = refFill(hit.key, hit.captures);
    const back = refResolve(config, path, locale, undefined, locale);
    return back && back.t === 2 && back.key === hit.key ? refSlash(config, path, "") : "";
  }
  return refHasUrl(config, hit, locale)
    ? refUrl(config, refFill(recordText(config, hit.key, locale)!, hit.captures), locale)
    : "";
}

/** Do two pages' templates meet at a URL at different rank, in the keys or a locale? */
function rankedIntersection(config: Config): boolean {
  const keys = Object.keys(config.map);
  const all = urls([...literalsOf(config), "z"]).filter((u) => u.length);
  for (const ns of ["", ...config.locales]) {
    const ts = keys.flatMap((k) => {
      const text = ns ? recordText(config, k, ns) : k;
      return text === undefined ? [] : [refParse(text, config.grammar)];
    });
    for (let i = 0; i < ts.length; i++)
      for (let j = 0; j < i; j++)
        if (
          refCompare(refRank(ts[i]!), refRank(ts[j]!)) !== 0 &&
          all.some((u) => refMatch(ts[i]!, u) && refMatch(ts[j]!, u))
        )
          return true;
  }
  return false;
}

/** The entries an error message names: key, the value's locale, and the namespace (`in "L"` / `as a key`). */
function named(message: string) {
  return [
    ...message.matchAll(
      /`pathnames\["([^"]*)"\](?:\["([^"]*)"\])?`(?: (?:in "([^"]*)"|(as a key)))?/g,
    ),
  ].map((m) => ({ key: m[1]!, value: m[2], ns: m[3] ?? (m[4] ? "" : undefined) }));
}

/**
 * A brute-force reason for a rejection, independent of the validator and BOUND to the
 * entries and the namespace the error names (B1r item 14); `undefined` if those entries
 * show none.
 */
function witness(config: Config, code: string, message: string): string | undefined {
  const { locales, grammar, mode } = config;
  // 5.6, from the text: a prefix that is another locale's code or prefix in any case
  if (code === "prefix_taken") {
    const texts = Object.entries(config.prefixes ?? {});
    return texts.find(([l, p]) =>
      locales.some(
        (o) =>
          o !== l &&
          (o.toLowerCase() === p.slice(1).toLowerCase() ||
            refPrefixText(config, o).toLowerCase() === p.slice(1).toLowerCase()),
      ),
    )?.[1];
  }
  const all = urls([...literalsOf(config), "z"]).filter((u) => u.length);
  const entries = named(message);
  const [first, second] = entries;
  if (!first || !(first.key in config.map)) return undefined;
  const textOf = (e: { key: string; value?: string }) =>
    e.value === undefined ? e.key : (config.map[e.key] || {})[e.value];
  const page = config.map[first.key];
  // 5.3: the two codes of `false`, from the text
  if (code === "unprefixed_false")
    return mode === "never" && first.value !== undefined && textOf(first) === false
      ? `${first.key} ${first.value}`
      : undefined;
  if (code === "false_param")
    return page === false && first.key.split("/")[1]!.startsWith("[") ? first.key : undefined;
  if (code === "false_overlap") {
    // a prefixed mode: the page outside i18n named first meets the second page's record in
    // the named locale at the same rank, or is outranked there by a record that is not the
    // same in every locale and as the key
    if (mode === "never" || page !== false || !second || second.ns === undefined) return undefined;
    const b = second.ns ? recordText(config, second.key, second.ns) : second.key;
    if (b === undefined) return undefined;
    const w = (() => {
      const ta = refParse(first.key, grammar);
      const tb = refParse(b, grammar);
      return urls([...literalsOf(config), "z"])
        .filter((u) => u.length)
        .find((u) => refMatch(ta, u) && refMatch(tb, u));
    })();
    if (!w) return undefined;
    const order = refCompare(refRank(refParse(first.key, grammar)), refRank(refParse(b, grammar)));
    const everywhere = ["", ...locales].every(
      (ns) => (ns ? recordText(config, second.key, ns) : second.key) === b,
    );
    return order === 0 || (order < 0 && !everywhere)
      ? `${first.key} and ${b} at /${w.join("/")}`
      : undefined;
  }
  if (code === "all_false")
    return first.value === undefined && page && locales.every((l) => page[l] === false)
      ? first.key
      : undefined;
  const text = textOf(first);
  if (typeof text !== "string") return undefined;
  const rec = (k: string, ns: string) => (ns ? recordText(config, k, ns) : k);
  const encPath = (t: string) => t.split("/").map(encSafe).join("/");
  /** A URL two templates share, when their ranks pass `test`. */
  const pairWitness = (a: string, b: string, test: (ra: number[], rb: number[]) => boolean) => {
    const ta = refParse(a, grammar);
    const tb = refParse(b, grammar);
    if (!test(refRank(ta), refRank(tb))) return undefined;
    return all.find((u) => refMatch(ta, u) && refMatch(tb, u))?.join("/");
  };
  switch (code) {
    case "segment": {
      const ok =
        grammar === "next"
          ? /^\[(\.\.\.)?\w+\]$|^\[\[\.\.\.\w+\]\]$/
          : /^\[(\.\.\.)?\w+\]$|^\[\[\w+\]\]$/;
      const segments = text.split("/");
      const names = segments.filter((x) => x.includes("[")).map((x) => x.replace(/[[\].]/g, ""));
      return segments.some((x) => /[[\]]/.test(x) && !ok.test(x)) ||
        new Set(names).size !== names.length
        ? text
        : undefined;
    }
    case "optional_not_last":
      return text
        .split("/")
        .slice(1, -1)
        .some((s) => /^\[(\[|\.\.\.)/.test(s))
        ? text
        : undefined;
    case "dot_segment":
      return text.split("/").some((s) => s === "." || s === "..") ? text : undefined;
    case "root":
      return text === "/" || (grammar === "nuxt" && /^\/\[\[\w+\]\]$/.test(text))
        ? text
        : undefined;
    case "locale_segment":
      return localeOf(text.split("/")[1]!, locales) || refPrefixLocale(config, text.split("/")[1]!)
        ? text
        : undefined;
    case "key_chars":
      return first.value === undefined &&
        text.split("/").some((s) => !s.includes("[") && /[^A-Za-z0-9._~-]/.test(s))
        ? text
        : undefined;
    case "shape": {
      if (first.value === undefined) return undefined;
      const k = first.key.split("/");
      const v = text.split("/");
      if (!first.key.includes("[") && !text.includes("[")) return undefined;
      return k.length !== v.length ||
        k.some((s, i) => (s.includes("[") || v[i]!.includes("[")) && s !== v[i])
        ? `${first.key} -> ${text}`
        : undefined;
    }
    case "value_is_key":
      return first.value !== undefined &&
        !text.includes("[") &&
        encPath(text) !== encPath(first.key) &&
        Object.keys(config.map).some((k) => encPath(k) === encPath(text))
        ? text
        : undefined;
    case "duplicate":
    case "overlap":
    case "optional_shadow": {
      if (!second || !(second.key in config.map) || first.key === second.key) return undefined;
      const ns = first.ns ?? "";
      const a = rec(first.key, ns);
      const b = rec(second.key, ns);
      if (a === undefined || b === undefined) return undefined;
      if (code === "duplicate")
        return encPath(a) === encPath(b) ? `${a} = ${b} (${ns || "keys"})` : undefined;
      const w =
        code === "optional_shadow"
          ? pairWitness(a, b, (ra, rb) => {
              const d = ra.findIndex((x, n) => x !== rb[n]);
              return d >= 0 && ra[d]! * rb[d]! === 2;
            })
          : pairWitness(a, b, (ra, rb) => refCompare(ra, rb) === 0);
      return w && `${a} and ${b} (${ns || "keys"}) at /${w}`;
    }
    case "unprefixed_overlap": {
      // The shared table: every locale's records and the keys (`""`, B1r item 4). The pair
      // the error names meets at a URL, and the higher-ranked one is not the same text in
      // both namespaces (the exemption of B.2).
      // 5.3: a page outside i18n has one unprefixed URL in every mode, so its pairs too
      if (!second || first.ns === undefined || second.ns === undefined) return undefined;
      if (mode !== "never" && !refOutside(config, first.key) && !refOutside(config, second.key))
        return undefined;
      if (first.ns === second.ns || first.key === second.key) return undefined;
      const a = rec(first.key, first.ns);
      const b = rec(second.key, second.ns);
      if (a === undefined || b === undefined) return undefined;
      const w = pairWitness(a, b, () => true);
      if (!w) return undefined;
      const order = refCompare(refRank(refParse(a, grammar)), refRank(refParse(b, grammar)));
      const top = order > 0 ? first.key : second.key;
      const [t1, t2] = [rec(top, first.ns), rec(top, second.ns)];
      return order === 0 || t1 === undefined || t2 === undefined || encPath(t1) !== encPath(t2)
        ? `${a} (${first.ns || "key"}) and ${b} (${second.ns || "key"}) at /${w}`
        : undefined;
    }
    case "unprefixed_shadow": {
      // The named high page outranks the named low page at a URL of the locale's records,
      // and among the keys the low page's canonical path is not the high page's with the
      // same parameters (so the cookie decides the page).
      if (mode !== "never" || !second || first.ns === undefined || !first.ns) return undefined;
      const l = first.ns;
      const highText = recordText(config, first.key, l);
      const lowText = recordText(config, second.key, l);
      if (highText === undefined || lowText === undefined) return undefined;
      const high = refParse(highText, grammar);
      const low = refParse(lowText, grammar);
      if (refCompare(refRank(high), refRank(low)) <= 0) return undefined;
      for (const u of all) {
        const c = refMatch(low, u);
        const inLocale = refMatch(high, u);
        if (!c || !inLocale) continue;
        const canonical = refSplit(refFill(second.key, c));
        const inKeys = canonical && refMatch(refParse(first.key, grammar), canonical);
        if (!inKeys || !same(inKeys, inLocale)) return `${second.key} ${JSON.stringify(c)} in ${l}`;
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

/**
 * Configurations the validator MUST accept (B1r item 14), each also run through every
 * assertion: the accepted pairs of design note B.2 and B.6, the two common cases, and the
 * valid `never` map whose higher-ranked record is the same in every locale.
 */
const cfg = (grammar: Grammar, mode: LocalePrefixMode, map: Config["map"]): Config => ({
  grammar,
  locales: ["en", "de", "fr"],
  mode,
  map,
});
export const MUST_ACCEPT: Array<[string, Config]> = [
  ["literal over template", cfg("next", "as-needed", { "/blog/new": {}, "/blog/[slug]": {} })],
  [
    "a deeper page over a catch-all (/shop/[...path] beside /shop/product/[id])",
    cfg("next", "always", {
      "/shop/product/[id]": { de: "/laden/produkt/[id]" },
      "/shop/[...path]": { de: "/laden/[...path]" },
    }),
  ],
  [
    "a root [...slug] beside translated routes under a prefixed mode (Next)",
    cfg("next", "as-needed", {
      "/[...slug]": {},
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/about": { de: "/ueber-uns" },
    }),
  ],
  [
    "a root [...slug] beside translated routes under a prefixed mode (Nuxt)",
    cfg("nuxt", "always", { "/[...slug]": {}, "/blog/[slug]": { de: "/artikel/[slug]" } }),
  ],
  [
    "values /p and /p/[[...xs]]: the exact parent (Next)",
    cfg("next", "as-needed", {
      "/support": { de: "/p" },
      "/archive/[[...xs]]": { de: "/p/[[...xs]]" },
    }),
  ],
  [
    "values /docs and /docs/[...path]: the exact parent (Nuxt)",
    cfg("nuxt", "as-needed", {
      "/help": { de: "/docs" },
      "/manual/[...path]": { de: "/docs/[...path]" },
    }),
  ],
  ["crossing /y/[b] and /[a]/x", cfg("next", "always", { "/y/[b]": {}, "/[a]/x": {} })],
  ["/p/[id] and /p/[[id]] (Nuxt)", cfg("nuxt", "as-needed", { "/p/[id]": {}, "/p/[[id]]": {} })],
  ["a param over a catch-all", cfg("nuxt", "always", { "/p/[id]": {}, "/p/[...xs]": {} })],
  [
    "a displaced key, read in its locale's records first",
    cfg("next", "as-needed", {
      "/blog/[s]": { de: "/artikel/[s]" },
      "/artikel/neu": { de: "/sonder" },
    }),
  ],
  [
    "the /info fixture of 1.6 under as-needed",
    cfg("next", "as-needed", { "/about": { de: "/info" }, "/info-page": { fr: "/info" } }),
  ],
  [
    "prototype-like parameter names reach the page intact (Next)",
    cfg("next", "as-needed", {
      "/p/[prototype]": { de: "/q/[prototype]" },
      "/r/[toString]/[hasOwnProperty]": {},
      "/s/[[...constructor]]": {},
    }),
  ],
  [
    "prototype-like parameter names reach the page intact (Nuxt)",
    cfg("nuxt", "always", {
      "/p/[prototype]": { de: "/q/[prototype]" },
      "/r/[toString]/[[valueOf]]": {},
      "/s/[...constructor]": {},
    }),
  ],
  [
    "never: a literal sibling the same in every locale",
    cfg("next", "never", { "/p/[x]": {}, "/p/new": {} }),
  ],
  [
    "never: a translated page whose higher-ranked sibling is the same everywhere",
    cfg("nuxt", "never", { "/news/[id]": { de: "/neu/[id]" }, "/news/sale": { de: "/rabatt" } }),
  ],
  [
    "5.3: pages outside i18n beside translated pages (Next)",
    cfg("next", "as-needed", {
      "/admin": false,
      "/tools/[...path]": false,
      "/about": { de: "/ueber", fr: false },
      "/blog/[slug]": { de: "/artikel/[slug]", fr: false },
    }),
  ],
  [
    "5.3: a locale switched off, its other locales' literal and template (Nuxt)",
    cfg("nuxt", "always", {
      "/about": { de: false, fr: "/a-propos" },
      "/blog/[slug]": { de: false, fr: "/article/[slug]" },
      "/admin": false,
    }),
  ],
  [
    "5.3: the canonical owner switched off in a locale (a disabled hop)",
    cfg("next", "as-needed", { "/news/[id]": { de: "/neu/[id]" }, "/news/sale": { de: false } }),
  ],
  [
    "5.3: a page outside i18n under never",
    cfg("next", "never", { "/admin": false, "/blog/[s]": { de: "/artikel/[s]" } }),
  ],
];

export function corpus(): Config[] {
  const rng = mulberry32(SEED);
  offRng = mulberry32(SEED ^ 0xfa15e);
  const out: Config[] = [
    CODEX_LOOP,
    OWNER_CHAIN,
    NEVER_PREFIXED,
    DETECTOR_SPLIT,
    NEVER_DISPLACED_KEY,
    NUXT_ROOT_TAIL,
    NUXT_FIRST_PARAM,
    NEVER_SHADOW,
    FIVE_PAGE_CHAIN,
    NEVER_SLUG,
  ];
  for (const grammar of ["next", "nuxt"] as const) {
    for (let i = 0; i < CONFIGS_PER_GRAMMAR; i++) out.push(generate(rng, grammar));
    for (let i = 0; i < DIRECTED_PER_GRAMMAR; i++) out.push(directed(rng, grammar));
  }
  // appended after the corpus above (which they leave unchanged): N10 of the review
  for (const grammar of ["next", "nuxt"] as const)
    for (let i = 0; i < DIRECTED_FALSE_PER_GRAMMAR; i++) out.push(directedFalse(rng, grammar));
  // `redirectOn: "all"` on every third generated as-needed configuration (the fixed ones above
  // keep "root": their tests pin the root answers)
  out.forEach((config, i) => {
    if (i >= 10 && config.mode === "as-needed" && i % 3 === 0) config.redirectOn = "all";
    // 5.7 on two of every four generated configurations, every mode: true, false, unset
    if (i >= 10 && i % 4 === 1) config.trailingSlash = true;
    if (i >= 10 && i % 4 === 2) config.trailingSlash = false;
    // 5.9 on one of every five, crossing the above
    if (i >= 10 && i % 5 === 3) config.redirectStatusCode = 308;
  });
  // 5.11: `prefix-and-default` copies of a third of the generated as-needed configurations,
  // appended (the corpus above is unchanged), each with its original's `redirectOn` (half of
  // them "all") and slash policy
  const originals = out.length;
  for (let i = 10; i < originals; i++)
    if (out[i]!.mode === "as-needed" && (i % 6 === 0 || i % 6 === 2))
      out.push({ ...out[i]!, mode: "prefix-and-default" });
  // 5.6: copies of every fifth generated configuration of a mode with prefixes, with a custom
  // prefix for one locale, drawn from their own stream: a fresh segment, a literal of the
  // keys (`locale_segment`), another locale's code in another case (`prefix_taken`), a dotted
  // prefix (review S6)
  const prefixRng = mulberry32(SEED ^ 0x9f1e);
  const withPrefixes = out.length;
  for (let i = 10; i < withPrefixes; i++) {
    const config = out[i]!;
    if (config.mode === "never" || i % 5 !== 3) continue;
    const pick = <T>(list: readonly T[]) => list[Math.floor(prefixRng() * list.length)]!;
    const locale = pick(config.locales);
    const others = config.locales.filter((l) => l !== locale);
    const segment = pick(["p", "q", "zz", "a", "q", pick(others).toUpperCase(), "v1.2"]);
    const prefixes = { [locale]: "/" + segment };
    if (prefixRng() < 0.3) prefixes[pick(others)] = "/" + pick(["r", "p2", "x"]);
    out.push({ ...config, prefixes });
  }
  // 5.7's dot rule: pages whose literal last segment has a dot, in every mode, under `true`
  // (appended, so the corpus above is unchanged)
  for (const mode of ["always", "as-needed", "never"] as const)
    out.push({
      grammar: "next",
      locales: ["en", "de"],
      mode,
      map: { "/a.b": { de: "/c.d" }, "/b/[x]": { de: "/d/[x]" } },
      trailingSlash: true,
      redirectStatusCode: 308,
    });
  return out;
}

// Heavy: the whole model over every URL of each alphabet. The work is counted (the floors);
// the time is the machine's, and a loaded machine passed the default 5 s per test.
/** R2b B1: the sizes of the hostile paths for the counted-work check (doubling at the end). */
const LINEAR_SIZES = [16, 128, 256];

describe("the property gate (design note F.2 #1)", { timeout: 120_000 }, () => {
  // The work runs in a hook, not while the file is collected (review R3): its timeout bounds it
  // and a throw fails the run as a test failure.
  let result: GateResult;
  beforeAll(() => {
    result = runGate(corpus());
  }, 900_000);

  it("a-f hold on every accepted configuration", () => {
    expect(result.failures, result.failures.join("\n")).toEqual([]);
  });

  it("the corpus is not vacuous: enough accepted, every B.2 code thrown, both routers consulted", async () => {
    const summary = JSON.stringify({ ...result, failures: result.failures.length }, null, 1);
    expect(result.accepted / result.configs, summary).toBeGreaterThanOrEqual(MIN_ACCEPTED_SHARE);
    for (const code of B2_CODES)
      expect(result.rejectedBy[code] ?? 0, `${code}\n${summary}`).toBeGreaterThan(0);
    // 5.6: the corpus draws a prefix that is another locale's code in another case
    expect(result.rejectedBy.prefix_taken ?? 0, summary).toBeGreaterThan(0);
    // B1r3: the case-variant first segments are rejected for a real defect of the model
    expect(result.rejectedWithDefect.locale_segment ?? 0, summary).toBeGreaterThan(0);
    // Item 15: what random generation rarely builds, with floors.
    expect(result.withRankedIntersection, summary).toBeGreaterThanOrEqual(FLOORS.ranked);
    expect(result.withOwnerHop, summary).toBeGreaterThanOrEqual(FLOORS.owner);
    expect(result.withPublicHop, summary).toBeGreaterThanOrEqual(FLOORS.public);
    // 5.3 and 5.5: disabled records in the corpus, every outcome met, template hrefs read back
    expect(result.withFalse, summary).toBeGreaterThanOrEqual(FLOORS.withFalse);
    expect(result.bypassRedirects, summary).toBeGreaterThanOrEqual(FLOORS.bypassRedirects);
    // Every count at 80 % of what the corpus measured at least (review R2b S4): a generator
    // regression that leaves one configuration of a kind fails.
    for (const [n, measured] of Object.entries(MEASURED))
      expect(result[n as keyof typeof MEASURED], `${n}\n${summary}`).toBeGreaterThanOrEqual(
        Math.floor(measured * 0.8),
      );
    if (process.env.GATE_SUMMARY)
      (await import("node:fs")).writeFileSync(process.env.GATE_SUMMARY, summary);
  });

  it("every route pattern of the Nuxt tables matches in linear work, counted (R2b B1)", () => {
    const report = linearWork(result.routePatterns.values(), LINEAR_SIZES);
    expect(report.failures, report.failures.join("\n")).toEqual([]);
    expect(report.patterns, JSON.stringify(report)).toBeGreaterThanOrEqual(FLOORS.routePatterns);
    expect(report.rootTails, JSON.stringify(report)).toBeGreaterThanOrEqual(FLOORS.rootTails);
    expect(result.emptySegments).toBeGreaterThanOrEqual(FLOORS.emptySegments);
    expect(report.lineTerminatorNamed, JSON.stringify(report)).toBeGreaterThan(0);
  });

  it("Codex's original four-page loop, shape rule off: the exact cycle, and the core stops at its bound", () => {
    // Not validated (the shape rule rejects it): the cycle the rule exists for.
    const trace: Trace = [];
    refResolve(CODEX_LOOP, "/r/v/f", "de", undefined, "de", trace, 3);
    expect(trace.map((t) => `${t.hop} ${t.key} ${JSON.stringify({ ...t.captures })}`)).toEqual([
      'start /a/[x]/u {"x":"f"}',
      'owner /a/f/[y] {"y":"u"}',
      'public /a/[z]/v {"z":"g"}',
      'owner /a/g/[w] {"w":"v"}',
      'public /a/[x]/u {"x":"f"}',
      'owner /a/f/[y] {"y":"u"}',
      'public /a/[z]/v {"z":"g"}',
      'owner /a/g/[w] {"w":"v"}',
      'public /a/[x]/u {"x":"f"}',
    ]);
    const c = compilePathnames(CODEX_LOOP.map, false)!;
    const capped = routingWork.capped;
    resolvePath(c, "/r/v/f", "de");
    expect(routingWork.capped - capped).toBe(1);
  });

  it("the five-page chain: owner, public, owner, public, in one request and one redirect", () => {
    expect(() =>
      validatePathnames(FIVE_PAGE_CHAIN.map, FIVE_PAGE_CHAIN.locales, "@comvi/gate", {
        emptyRest: false,
      }),
    ).not.toThrow();
    const trace: Trace = [];
    refResolve(FIVE_PAGE_CHAIN, "/d/m/n/o/p", "de", undefined, "de", trace);
    expect(trace.map((t) => `${t.hop} ${t.key}`)).toEqual([
      "start /k/[a]/[b]/[c]/[d]",
      "owner /k/m/[b]/[c]/[d]",
      "public /q/m/n/[c]/[d]",
      "owner /q/m/n/o/[d]",
      "public /z/z",
    ]);
    const c = compilePathnames(FIVE_PAGE_CHAIN.map, false)!;
    const first = middleware(FIVE_PAGE_CHAIN, c, "/de/d/m/n/o/p", "de");
    expect(first).toMatchObject({ status: 307, location: "/de/f/m/n/o/p", page: { key: "/z/z" } });
    expect(middleware(FIVE_PAGE_CHAIN, c, "/de/f/m/n/o/p", "de")).toMatchObject({
      status: 200,
      page: { key: "/z/z", via: 1 },
    });
  });

  it("never, no cookie: the first visit to /info selects de (the reference's own selection)", () => {
    expect(refSelect(NEVER_SLUG, "/info", undefined, undefined).locale).toBe("de");
    const c = compilePathnames(NEVER_SLUG.map, false)!;
    expect(middleware(NEVER_SLUG, c, "/info", undefined)).toMatchObject({
      status: 200,
      locale: "de",
      page: { key: "/about" },
    });
    expect(defects(NEVER_SLUG)).toEqual([]);
  });

  it.each(["as-needed", "never"] as const)(
    "the named leading-locale limit changes the page (%s, detector en): /de/en/q promises /[x]/q, renders /q",
    (mode) => {
      const config: Config = {
        grammar: "next",
        locales: ["en", "de"],
        mode,
        map: { "/[x]/q": {}, "/q": {} },
      };
      const c = compilePathnames(config.map, false)!;
      const first = middleware(config, c, "/de/en/q", "de", false, "en");
      expect(first).toMatchObject({
        status: 307,
        location: "/en/q",
        page: { key: "/[x]/q", captures: { x: "en" } },
      });
      const second = middleware(config, c, "/en/q", "en", false, "en");
      expect(second).toMatchObject({ status: 307, location: "/q" });
      expect(middleware(config, c, "/q", "en", false, "en")).toMatchObject({
        status: 200,
        page: { key: "/q" },
      });
    },
  );

  it("the owner chain ends at its third page in one request", () => {
    const c = compilePathnames(OWNER_CHAIN.map, false)!;
    expect(
      validatePathnames(OWNER_CHAIN.map, OWNER_CHAIN.locales, "@comvi/gate", { emptyRest: false }),
    ).toBeUndefined();
    expect(middleware(OWNER_CHAIN, c, "/de/k/m/n", "de")).toMatchObject({
      status: 307,
      location: "/de/t",
    });
    expect(defects(OWNER_CHAIN)).toEqual([]);
  });

  it("D.1 as written redirects twice under `never` with a prefix; the amended step 4 once", () => {
    const c = compilePathnames(NEVER_PREFIXED.map, false)!;
    const asWritten = middleware(NEVER_PREFIXED, c, "/en/a/a/d", "en", true);
    expect(asWritten).toMatchObject({ status: 307, location: "/a/a/d" });
    expect(middleware(NEVER_PREFIXED, c, "/a/a/d", "en", true)).toMatchObject({
      status: 307,
      location: "/a/c/d",
    });
    expect(middleware(NEVER_PREFIXED, c, "/en/a/a/d", "en")).toMatchObject({
      status: 307,
      location: "/a/c/d",
    });
    expect(middleware(NEVER_PREFIXED, c, "/a/c/d", "en")).toMatchObject({ status: 200 });
  });

  it("without the two Nuxt generation rules the real vue-router shows Codex's two cases", () => {
    NUXT_RULES = false;
    try {
      expect(defects(NUXT_ROOT_TAIL).join("\n")).toMatch(
        /\(d\) vue-router 5 at \/de \(de\) picks \/\[\.\.\.rest\]@de .*the matcher answered unmapped/,
      );
      expect(defects(NUXT_FIRST_PARAM).join("\n")).toMatch(
        /\(d\) vue-router 5 at \/de\/help \(de\) picks \/\[section\]\/help@en@u \{"section":"de"\}/,
      );
    } finally {
      NUXT_RULES = true;
    }
    expect(defects(NUXT_ROOT_TAIL)).toEqual([]);
    expect(defects(NUXT_FIRST_PARAM)).toEqual([]);
  });

  it.each(MUST_ACCEPT)("must be accepted, and hold: %s", (_why, config) => {
    expect(() =>
      validatePathnames(config.map, config.locales, "@comvi/gate", {
        emptyRest: config.grammar === "nuxt",
        unprefixed: config.mode === "never" ? config.locales : undefined,
      }),
    ).not.toThrow();
    expect(defects(config)).toEqual([]);
  });

  it("B1's accepted never example is one URL, two pages (h); now unprefixed_shadow", () => {
    expect(defects(NEVER_SHADOW).join("\n")).toMatch(
      /\(h\) \/blog\/neu under never is \["\/blog\/\[s\]",\[\["s","neu"\]\]\] \[cookie en\], \["\/artikel\/neu",\[\]\] \[cookie de\]/,
    );
    expect(() =>
      validatePathnames(NEVER_SHADOW.map, NEVER_SHADOW.locales, "@comvi/gate", {
        emptyRest: false,
        unprefixed: NEVER_SHADOW.locales,
      }),
    ).toThrow(expect.objectContaining({ code: "unprefixed_shadow" }));
  });

  it("B1r3: the bucketed validator gives every corpus configuration the verdict of the one it replaced", () => {
    let caseRule = 0;
    let withFalse = 0;
    for (const config of [...corpus(), ...MUST_ACCEPT.map(([, c]) => c)]) {
      // The reference predates `false` (it throws `later` on it): 5.3 is a deliberate change.
      if (JSON.stringify(config.map).includes("false")) {
        withFalse++;
        continue;
      }
      const opts = {
        emptyRest: config.grammar === "nuxt",
        unprefixed: config.mode === "never" ? config.locales : undefined,
      };
      const verdict = (run: typeof validatePathnames) => {
        try {
          run(config.map, config.locales, "@comvi/gate", opts);
          return "accepted";
        } catch (error) {
          return (error as Error).message;
        }
      };
      const after = verdict(validatePathnames);
      // The one deliberate change since the reference: a first segment that is a locale code
      // in another case is `locale_segment` now (B1r3); every other verdict is identical.
      if (/must not start with a locale code \("[^"]+", the locale "/.test(after)) {
        caseRule++;
        continue;
      }
      expect(after, JSON.stringify(config)).toBe(verdict(validateBefore));
    }
    expect(caseRule).toBeGreaterThan(0);
    expect(withFalse).toBeGreaterThan(0);
  });

  it("Codex's four-page loop is rejected by the shape rule, and is a real loop", () => {
    expect(() =>
      validatePathnames(CODEX_LOOP.map, CODEX_LOOP.locales, "@comvi/gate", { emptyRest: false }),
    ).toThrow(/must keep the shape of its key/);
    expect(defects(CODEX_LOOP).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// D1: domains (routing contract 5.4), from their OWN random stream, so the corpus above is
// unchanged. 2–3 domains with overlapping locales over a generated configuration (one without
// `false`: 5.3 × domains is the unit tests'), a `Host` per request (each domain, one in upper
// case, an unknown host), the model of the wired middleware (D.1 with the scope before
// selection and the destination of every URL) against a reference written from the text:
// destination first, the prefix by THAT domain's default, home domains, a cross-domain 307
// without a cookie, an unknown host as no domains.
// ---------------------------------------------------------------------------

interface DomainCase extends Config {
  domains: DomainConfig[];
}
const HOSTS = ["d0.test", "d1.test:8080", "d2.test"];

export function domainCorpus(count = 120): DomainCase[] {
  const rng = mulberry32(SEED ^ 0xd0a1);
  // review S1: `false` for locales that are no domain's default, from a third stream
  const offDomains = mulberry32(SEED ^ 0xd0a3);
  // review R2b S4: trailing slash, custom prefixes and status from a fourth stream (the cases
  // above are unchanged)
  const vary = mulberry32(SEED ^ 0xd0a4);
  const keep = offRng;
  offRng = mulberry32(SEED ^ 0xd0a2);
  const out: DomainCase[] = [];
  try {
    for (let guard = 0; out.length < count && guard < count * 20; guard++) {
      const config = generate(rng, rng() < 0.5 ? "next" : "nuxt");
      // a page outside i18n stays (5.3); a locale switched off by `generate` does not
      if (Object.values(config.map).some((p) => p && Object.values(p).includes(false))) continue;
      if (rng() < 0.25) config.mode = "prefix-and-default";
      if (rng() < 0.3 && impliesDefault(config.mode)) config.redirectOn = "all";
      const { locales } = config;
      const n = rng() < 0.5 ? 2 : 3;
      const domains: Array<DomainConfig & { locales: string[] }> = [];
      for (let i = 0; i < n; i++) {
        const d = locales[(i + Math.floor(rng() * 2)) % locales.length]!;
        const own = [d, ...locales.filter((l) => l !== d && rng() < 0.45)];
        domains.push({ domain: HOSTS[i]!, defaultLocale: d, locales: own });
      }
      // every locale in some domain (the union is the top locales)
      for (const l of locales)
        if (!domains.some((d) => d.locales.includes(l))) domains[0]!.locales.push(l);
      const defaults = new Set([locales[0]!, ...domains.map((d) => d.defaultLocale)]);
      for (const page of Object.values(config.map))
        for (const l of locales)
          if (page && !defaults.has(l) && offDomains() < 0.25) page[l] = false;
      const slash = vary();
      if (slash < 1 / 3) config.trailingSlash = true;
      else if (slash < 2 / 3) config.trailingSlash = false;
      if (vary() < 0.3) config.redirectStatusCode = 308;
      // a custom prefix for a locale that is not the default (a dotted one too, 5.6)
      if (vary() < 0.35 && config.mode !== "never")
        config.prefixes = { [locales[1]!]: vary() < 0.5 ? "/x1" : "/v1.2" };
      out.push({ ...config, domains });
    }
  } finally {
    offRng = keep;
  }
  return out;
}

/** Reference, from the text: the domain a host is (exact with port, without case). */
const refHere = (dc: DomainCase, host: string | undefined) =>
  host ? dc.domains.find((d) => d.domain.toLowerCase() === host.toLowerCase()) : undefined;
/** Reference: the home of a locale: where it is the default, else the first that lists it. */
const refHome = (dc: DomainCase, l: string) =>
  dc.domains.find((d) => d.defaultLocale === l) ?? dc.domains.find((d) => d.locales.includes(l))!;
/** Reference: U with the domain defaults (2.2). */
const refShared = (dc: DomainCase) => {
  if (dc.mode === "never") return dc.locales;
  if (dc.mode === "always") return undefined;
  const u = [...new Set([dc.locales[0]!, ...dc.domains.map((d) => d.defaultLocale)])];
  return u.length > 1 ? u : undefined;
};

/** A request of the domains block: the cookie, an Accept-Language list in q order, the app's detector. */
interface DomainRequest {
  cookie?: string;
  header?: readonly string[];
  detector?: string;
}

/**
 * The reference's answer to a request on `host`: `200 <locale> <page>`, `307 <location>
 * <locale> cookie|- <page>` or `404`. Selection, from the text: the app's detector (a locale the
 * host serves, else the HOST's default: review S4b); the prefix; step 4 (the host's default);
 * else the cookie when the host serves it, the slug's locale under never, the first header
 * entry the host serves, else the host's (or the top) default. A page `false` in the locale:
 * 404 with a prefix or a detector, else ONE reselection over the same sources among the host's
 * locales where the page has a URL (its first segment not read as a prefix), else 404. The
 * destination: this host when it serves the locale, an unknown host as no domains, else the
 * locale's home; the prefix by the destination's default; a cross-domain redirect is always
 * prefixed and writes no cookie.
 */
function refDomainOutcome(dc: DomainCase, host: string, path: string, req: DomainRequest): string {
  const here = refHere(dc, host);
  const scope = here ? here.locales : dc.locales;
  const def = here ? here.defaultLocale : dc.locales[0]!;
  const segments = path.split("/");
  const urlLocale = segments[1] ? refPrefixLocale(dc, segments[1]) : undefined;
  const rest = urlLocale ? "/" + segments.slice(2).join("/") : path;
  const implied = refImplied(dc) && rest !== "/";
  let slug: string | undefined;
  const url = refSplit(rest);
  if (dc.mode === "never" && !urlLocale && url && !refWinner(dc, "", url)) {
    const found = dc.locales.filter((l) => refWinner(dc, l, url));
    if (found.length === 1) slug = found[0];
  }
  /** the sources in their order among `ok` locales the host serves; `undefined`: none */
  const sources = (ok: (l: string) => boolean) =>
    [req.cookie, slug, ...(req.header ?? [])].find((l) => l && scope.includes(l) && ok(l));
  let locale: string;
  let via: "custom" | "path" | "implied" | "detected" | "default";
  if (req.detector) {
    locale = scope.includes(req.detector) ? req.detector : def;
    via = "custom";
  } else if (urlLocale) [locale, via] = [urlLocale, "path"];
  else if (implied) [locale, via] = [def, "implied"];
  else {
    const found = sources(() => true);
    [locale, via] = found ? [found, "detected"] : [def, "default"];
  }
  let hit = malformed(rest)
    ? undefined
    : refResolve(dc, rest, urlLocale ?? locale, refShared(dc), locale);
  // 5.3: a page outside i18n, on any host (the main reference's rule)
  if (hit && hit.t === 2) {
    if (urlLocale) return "404";
    const own = refSlash(dc, refFill(hit.key, hit.captures), "");
    return sameUrl(own, rest)
      ? `bypass ${hit.key}`
      : `307 ${own} [${refCode(dc, urlLocale, req.detector, false, locale)}] bypass ${hit.key}`;
  }
  let reselected = false;
  if (hit && hit.t === 1) {
    if (urlLocale || req.detector) return "404";
    // where the page has a URL, its first segment not read as a prefix (S2)
    const h = hit;
    const usable = (l: string) => {
      if (!refHasUrl(dc, h, l)) return false;
      const text = refFill(recordText(dc, h.key, l)!, h.captures);
      const prefixed =
        dc.mode === "always" ||
        ((dc.mode === "as-needed" || dc.mode === "prefix-and-default") && l !== def);
      return prefixed || !refPrefixLocale(dc, text.split("/")[1]!);
    };
    const again = implied ? undefined : sources(usable);
    const chosen = again ?? def;
    if (!usable(chosen)) return "404";
    locale = chosen;
    hit = { ...hit, t: 0 };
    reselected = true;
  }
  const page = hit ? refFill(recordText(dc, hit.key, locale)!, hit.captures) : rest;
  // a prefixed root is the bare prefix (`/de`, `/de/` under trailingSlash true)
  const withPrefix = page === "/" ? "" : page;
  // the destination, then the prefix by its default
  const dest = here && !here.locales.includes(locale) ? refHome(dc, locale) : undefined;
  const destDefault = dest ? dest.defaultLocale : def;
  const kept = dc.mode === "prefix-and-default" && urlLocale === locale && locale === destDefault;
  const prefixed =
    dc.mode === "always" ||
    ((dc.mode === "as-needed" || dc.mode === "prefix-and-default") && locale !== destDefault) ||
    kept;
  const local = prefixed
    ? refSlash(dc, withPrefix, `/${refPrefixText(dc, locale)}`)
    : refSlash(dc, page, "");
  const id = hit ? JSON.stringify([hit.key, Object.entries(hit.captures).sort()]) : "-";
  // a cross-domain redirect carries the prefix in every mode (the destination has no cookie)
  // 5.9: another domain is always 307; else the configured status only where the URL alone
  // decides: the locale is the request's prefix and the target keeps a prefix (by the host's
  // default), or the default an unprefixed path implies; never for a detector or a reselection
  if (dest)
    return `307 https://${dest.domain}${refSlash(dc, withPrefix, `/${refPrefixText(dc, locale)}`)} ${locale} - ${id} 307`;
  if (sameUrl(local, path)) return `200 ${locale} ${id}`;
  const writes =
    !reselected && via !== "implied" && req.cookie !== locale && !(via === "path" && prefixed);
  const code =
    !dc.redirectStatusCode || req.detector || reselected
      ? 307
      : urlLocale
        ? prefixed
          ? dc.redirectStatusCode
          : 307
        : implied
          ? dc.redirectStatusCode
          : 307;
  return `307 ${local} ${locale} ${writes ? "cookie" : "-"} ${id} ${code}`;
}

/** The model of the wired adapter (D.1 + D1's two plugin points), from the core. */
function domainMiddleware(
  dc: DomainCase,
  c: CompiledPathnames,
  host: string,
  path: string,
  req: DomainRequest,
): string {
  const { locales, mode } = dc;
  const routing = {
    defaultLocale: locales[0]!,
    localePrefix: mode,
    locales,
    trailingSlash: dc.trailingSlash,
    localePrefixes: dc.prefixes,
  };
  const scope = domainScope(dc.domains, host);
  const destOf = domainDestOf(dc.domains, routing.defaultLocale, host, "https:");
  const { locale: urlLocale, rest } = splitLocalePrefix(path, locales, dc.prefixes);
  const config = {
    locales,
    defaultLocale: routing.defaultLocale,
    localePrefix: mode,
    localePrefixes: dc.prefixes,
    localeDetection: {
      order: ["cookie", "accept-language"] as LocaleDetectionSource[],
      redirectOn: dc.redirectOn ?? ("root" as const),
    },
  };
  // the adapter's reader: Accept-Language matched against the candidates it is given
  const header = req.header && headerText(req.header);
  const read = (source: LocaleDetectionSource, candidates: readonly string[] = locales) =>
    source === "cookie"
      ? req.cookie
      : source === "accept-language" && header
        ? resolveAcceptLanguage(header, candidates)
        : undefined;
  const slug = mode === "never" && !urlLocale ? slugLocale(c, rest) : undefined;
  const selected =
    customLocale(req.detector, locales, routing.defaultLocale, scope) ??
    selectLocale(config, path, read, slug, { scope });
  let locale = selected.locale;
  const r = malformed(rest)
    ? undefined
    : resolvePath(
        c,
        rest,
        urlLocale ?? locale,
        domainsUnprefixed(mode, locales, routing.defaultLocale, dc.domains),
        locale,
      );
  // 5.3: a page outside i18n, on any host: bypassed at its own URL, 404 with a prefix, else ONE
  // redirect there (unprefixed, no cookie: the status follows how the locale was chosen)
  if (r && r.t === 2) {
    if (urlLocale) return "404";
    const own = finishUrl({ ...routing, localePrefix: "never" }, pathOf(c, r, locale)!, locale);
    return sameUrl(own, path)
      ? `bypass ${r.key}`
      : `307 ${own} [${statusRule(selected.via, false, dc.redirectStatusCode)}] bypass ${r.key}`;
  }
  let page = r && r.t === 0 ? r : undefined;
  let reselected = false;
  if (r && r.t === 1) {
    if (urlLocale || req.detector) return "404";
    const ok = (l: string) => hasUrl(c, routing, r, l, 0, destOf(l, 0));
    const again = selectLocale(config, path, read, slug, { ok, scope });
    if (!ok(again.locale)) return "404";
    locale = again.locale;
    page = { t: 0, key: r.key, captures: r.captures, via: 2 };
    reselected = true;
  }
  const dest = destOf(locale, 0);
  const want = finishUrl(routing, page ? pathOf(c, page, locale)! : rest, locale, {
    op: incomingOp(routing, urlLocale, locale, dest),
    dest,
  });
  const id = page ? JSON.stringify([page.key, Object.entries(page.captures).sort()]) : "-";
  // 5.9: a redirect to another domain counts as writing (always 307, the adapters' `away`)
  if (dest.o)
    return `307 ${domainRedirectUrl(routing, page ? pathOf(c, page, locale)! : rest, locale, dest)} ${locale} - ${id} ${statusRule(selected.via, true, dc.redirectStatusCode)}`;
  if (sameUrl(want, path)) return `200 ${locale} ${id}`;
  // the adapters' cookie decision and status (the main gate's model, the prefix by the host's
  // default)
  const drops =
    !!urlLocale &&
    prefixUse(mode, locale === dest.d) !== 1 &&
    incomingOp(routing, urlLocale, locale, dest) !== 1;
  const keeps = selected.via === "path" && !reselected && !drops;
  const writes = !keeps && !reselected && selected.via !== "implied" && req.cookie !== locale;
  const code = statusRule(
    reselected ? "detected" : selected.via,
    writes || drops,
    dc.redirectStatusCode,
  );
  return `307 ${want} ${locale} ${writes ? "cookie" : "-"} ${id} ${code}`;
}

/** What the domains stream counted on 02.12.2026 (the fixed seed); floors at 80 %. */
const DOMAIN_MEASURED = {
  accepted: 36,
  requests: 144_675,
  crossDomain: 11_561,
  crossAndPath: 11_561,
  crossThenDrop: 4_347,
  hasUrlDest: 6_108,
  notFound: 3_318,
  detectorFallback: 21_063,
  headerScoped: 9_747,
  withFalse: 17,
  unknownHost: 28_935,
  absolute: 16_021,
  alternates: 864,
  withSlash: 27,
  withCustomPrefixes: 8,
  with308: 9,
  withOutside: 8,
  bypassed: 450,
  permanent: 751,
} as const;
/** Rejected configurations of the domains stream on the fixed seed (every one with a code). */
const DOMAIN_REJECTED = 84;

export function runDomainGate(cases: readonly DomainCase[]) {
  const result = {
    cases: cases.length,
    accepted: 0,
    requests: 0,
    crossDomain: 0,
    crossAndPath: 0,
    crossThenDrop: 0,
    hasUrlDest: 0,
    notFound: 0,
    detectorFallback: 0,
    headerScoped: 0,
    withFalse: 0,
    unknownHost: 0,
    absolute: 0,
    alternates: 0,
    /** accepted cases with `trailingSlash` set, custom prefixes, status 308, a page outside i18n */
    withSlash: 0,
    withCustomPrefixes: 0,
    with308: 0,
    withOutside: 0,
    /** answers: a page outside i18n bypassed or redirected to; a redirect with the configured 308 */
    bypassed: 0,
    permanent: 0,
    /** rejected cases by code (review R3: none discarded silently; a throw without a code fails) */
    rejected: {} as Record<string, number>,
    failures: [] as string[],
  };
  cases.forEach((dc, index) => {
    const fail = (what: string) => {
      if (result.failures.length < 12)
        result.failures.push(`domains seed=${SEED} case=${index} ${JSON.stringify(dc)}\n  ${what}`);
    };
    const U = domainsUnprefixed(dc.mode, dc.locales, dc.locales[0]!, dc.domains);
    try {
      validatePathnames(dc.map, dc.locales, "@comvi/gate", {
        emptyRest: dc.grammar === "nuxt",
        unprefixed: U,
        prefixes: dc.prefixes,
        domains: dc.domains,
        defaultLocale: dc.locales[0],
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (!code) fail(`rejected without a code: ${String(error)}`);
      else result.rejected[code] = (result.rejected[code] ?? 0) + 1;
      return;
    }
    result.accepted++;
    if (JSON.stringify(dc.map).includes("false")) result.withFalse++;
    if (dc.trailingSlash !== undefined) result.withSlash++;
    if (dc.prefixes) result.withCustomPrefixes++;
    if (dc.redirectStatusCode) result.with308++;
    if (Object.values(dc.map).includes(false)) result.withOutside++;
    const c = compilePathnames(dc.map as PathnamesMap, dc.grammar === "nuxt")!;
    const allowed = new Set(dc.domains.map((d) => d.domain.toLowerCase()));
    const absoluteOk = (url: string, what: string) => {
      if (!/^https?:/.test(url)) return;
      result.absolute++;
      if (!allowed.has(new URL(url).host)) fail(`${what}: ${url} is on no configured domain`);
    };
    const tokens = [...requestTokens(dc).base, "z"];
    const short = urls(tokens)
      .filter((u) => u.length <= 2)
      .map((u) => "/" + u.join("/"));
    const paths = [
      ...short,
      ...dc.locales.flatMap((l) =>
        short.map((p) => `/${refPrefixText(dc, l)}${p === "/" ? "" : p}`),
      ),
    ];
    // the cookies; then, without a cookie, an Accept-Language list (reversed: its first entries
    // the host may not serve) and every detector answer, an invalid one included
    const requests: DomainRequest[] = [
      ...[undefined, ...dc.locales].map((cookie) => ({ cookie })),
      { header: [...dc.locales].reverse() },
      ...[...dc.locales, "xx"].map((detector) => ({ detector })),
    ];
    for (const host of [...HOSTS, HOSTS[0]!.toUpperCase(), "unknown.test"])
      for (const req of requests)
        for (const path of paths) {
          result.requests++;
          const got = domainMiddleware(dc, c, host, path, req);
          const want = refDomainOutcome(dc, host, path, req);
          const label = `on ${host} ${path} ${JSON.stringify(req)}`;
          if (got !== want) {
            fail(`(i) ${label} is ${got}; the reference says ${want}`);
            continue;
          }
          if (host === "unknown.test") result.unknownHost++;
          if (got.includes(" bypass ") || got.startsWith("bypass ")) result.bypassed++;
          if (got.startsWith("307 ") && got.endsWith(" 308")) result.permanent++;
          if (got === "404") {
            result.notFound++;
            continue;
          }
          if (
            req.detector &&
            !refHere(dc, host)?.locales.includes(req.detector) &&
            refHere(dc, host)
          )
            result.detectorFallback++;
          if (req.header && got.split(" ")[got.startsWith("200") ? 1 : 2] !== req.header[0])
            result.headerScoped++;
          const [status, location, locale] = got.split(" ");
          if (status !== "307") continue;
          absoluteOk(location!, label);
          // follow it once: on the destination host (a cross-domain redirect: a fresh cookie jar)
          const cross = /^https?:/.test(location!);
          const nextHost = cross ? new URL(location!).host : host;
          const nextPath = cross ? new URL(location!).pathname : location!;
          if (cross) {
            result.crossDomain++;
            if (urlLocaleOf(dc, path) && !sameUrl(stripLocalePrefixText(dc, path), nextPath))
              result.crossAndPath++;
          }
          const next: DomainRequest = {
            ...req,
            cookie: cross ? undefined : got.includes(" cookie ") ? locale : req.cookie,
          };
          const second = domainMiddleware(dc, c, nextHost, nextPath, next);
          if (second.startsWith(`200 ${locale} `)) continue;
          // the bound across domains: the destination's prefix drop, which records the choice,
          // and then the page; never a third response
          const [s2, l2, loc2, writes2] = second.split(" ");
          const third =
            cross &&
            s2 === "307" &&
            loc2 === locale &&
            writes2 === "cookie" &&
            !/^https?:/.test(l2!)
              ? domainMiddleware(dc, c, nextHost, l2!, { ...next, cookie: locale })
              : undefined;
          if (third && third.startsWith(`200 ${locale} `)) {
            result.crossThenDrop++;
            continue;
          }
          fail(
            `(a) ${label} -> ${location} -> ${second}${third ? ` -> ${third}` : ""}: more than the bound`,
          );
        }
    // alternates on the homes, from every host; absolute URLs on configured domains
    for (const u of urls(tokens).filter((x) => x.length && x.length <= 2)) {
      const owner = refWinner(dc, "", u);
      if (!owner) continue;
      for (const host of [...HOSTS, "unknown.test"]) {
        const destOf = domainDestOf(dc.domains, dc.locales[0]!, host, "https:");
        const routing = {
          defaultLocale: dc.locales[0]!,
          localePrefix: dc.mode,
          locales: dc.locales,
          trailingSlash: dc.trailingSlash,
          localePrefixes: dc.prefixes,
        };
        const alt = alternatesOf(c, routing, owner, dc.locales[0]!, true, undefined, destOf);
        result.alternates++;
        for (const [l, url] of Object.entries(alt.languages ?? {})) {
          absoluteOk(url, `alternates ${l}`);
          const code = l === "x-default" ? dc.locales[0]! : l;
          const home = refHome(dc, code);
          // (k) a locale where the page is `false` is never listed (review S1)
          const record = recordText(dc, owner.key, code);
          if (record === undefined) {
            fail(`(k) the alternates of ${owner.key} from ${host} list ${l}, where it is false`);
            continue;
          }
          // the path, from the text: the prefix decided by the HOME's default (E4)
          const text = refFill(record, owner.captures);
          const prefixed =
            dc.mode === "always" ||
            ((dc.mode === "as-needed" || dc.mode === "prefix-and-default") &&
              code !== home.defaultLocale);
          const want =
            `https://${home.domain}` +
            (prefixed
              ? refSlash(dc, text === "/" ? "" : text, `/${refPrefixText(dc, code)}`)
              : refSlash(dc, text, ""));
          if (url !== want)
            fail(
              `(k) the ${l} alternate of ${owner.key} from ${host} is ${url}; the reference says ${want}`,
            );
          if (new URL(url).host !== home.domain.toLowerCase())
            fail(
              `(k) the ${l} alternate of ${owner.key} from ${host} is ${url}; its home is ${home.domain}`,
            );
        }
        for (const l of dc.locales)
          for (const op of [0, 1, 2] as const) {
            const url = pageUrl(c, routing, owner, l, { op, dest: destOf(l, op) });
            absoluteOk(url, `pageUrl ${l} op ${op}`);
            // (m) with the destination (review S2)
            result.hasUrlDest++;
            if (hasUrl(c, routing, owner, l, op, destOf(l, op)) !== (url !== ""))
              fail(
                `(m) hasUrl ${owner.key} in ${l} op ${op} from ${host} disagrees with pageUrl "${url}"`,
              );
          }
      }
    }
  });
  return result;
}
const urlLocaleOf = (dc: DomainCase, path: string) => refPrefixLocale(dc, path.split("/")[1] ?? "");
const stripLocalePrefixText = (dc: DomainCase, path: string) =>
  urlLocaleOf(dc, path) ? "/" + path.split("/").slice(2).join("/") : path;

describe("the property gate with domains (D1, its own stream)", () => {
  let result: ReturnType<typeof runDomainGate>;
  beforeAll(() => {
    result = runDomainGate(domainCorpus());
  }, 900_000);
  it("every request: the reference's answer; the bound across domains (two responses at most: the domain change with the path, then the destination's prefix drop); absolute URLs on configured domains; alternates on the homes", () => {
    expect(result.failures, result.failures.join("\n")).toEqual([]);
  });
  it("is not vacuous", async () => {
    const summary = JSON.stringify({ ...result, failures: result.failures.length });
    if (process.env.DOMAIN_GATE_SUMMARY)
      (await import("node:fs")).writeFileSync(process.env.DOMAIN_GATE_SUMMARY, summary);
    // Every count at 80 % of what the fixed seed measured (review R3: no `> 0` floor), the
    // rejected configurations counted too.
    for (const [n, measured] of Object.entries(DOMAIN_MEASURED))
      expect(result[n as keyof typeof DOMAIN_MEASURED], `${n} ${summary}`).toBeGreaterThanOrEqual(
        Math.floor(measured * 0.8),
      );
    const rejected = Object.values(result.rejected).reduce((a, b) => a + b, 0);
    expect(rejected, summary).toBeGreaterThanOrEqual(Math.floor(DOMAIN_REJECTED * 0.8));
  });
});
