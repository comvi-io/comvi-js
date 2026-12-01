/**
 * THE PROPERTY GATE of localized pathnames (design note F.2 #1; routing contract §6). It
 * replaces further design review: the running gate is the arbiter of the design.
 *
 * A seeded generator writes small configurations (2–5 pages over a tiny alphabet, every
 * segment kind of the adapter's grammar, 2–3 locales, `always` / `as-needed` / `never`),
 * most under the shape rule R1 and some not. The validator decides which are accepted.
 * For every accepted configuration, every locale and every request path of up to four
 * segments over the configuration's own alphabet (plus a free value and a locale code):
 *
 * a. no loop, one redirect: the middleware modelled on design note D.1 redirects at most
 *    once; the request for the redirect target answers 200;
 * b. the fixed point never reaches its hop bound (`routingWork.capped`);
 * c. the promise is kept: the target renders the identity the first request resolved,
 *    with `via: 1`;
 * d. vue-router agrees (Nuxt's grammar): the real `createRouterMatcher` of vue-router 5 and
 *    4, given the locale's records the way Nuxt writes them and `sensitive: true`, picks
 *    the same page and parameters at the public path (the union over the locales under
 *    `never`, the one shared table);
 * e. Next agrees (Next's grammar): the real `getSortedRoutes` and route matcher of Next 16,
 *    on the keys (configurations it rejects as file trees are counted and skipped), pick
 *    the same page at the canonical path, static routes first;
 * f. round trip (B.5): every identity read back in every locale is itself with `via: 1`,
 *    or exception E1 holds by its own definition;
 * g. validation is not vacuous: every code of B.2 is thrown by the corpus, and every
 *    rejection is checked for a true reason by a brute-force witness written here,
 *    independently of the core.
 *
 * Deterministic: a fixed seed, a fixed number of configurations; the seed and the
 * configuration are printed with every failure. No timing anywhere.
 */
import { describe, expect, it } from "vitest";
import { getSortedRoutes } from "next/dist/shared/lib/router/utils/sorted-routes";
import { getRouteRegex } from "next/dist/shared/lib/router/utils/route-regex";
import { getRouteMatcher } from "next/dist/shared/lib/router/utils/route-matcher";
import { createRouterMatcher as createRouterMatcher5, START_LOCATION as START5 } from "vue-router";
import {
  createRouterMatcher as createRouterMatcher4,
  START_LOCATION as START4,
} from "vue-router-4";
import {
  canonicalOf,
  compilePathnames,
  finishUrl,
  parseTemplate,
  pathOf,
  resolveHref,
  resolvePath,
  routingWork,
  splitLocalePrefix,
  validatePathnames,
  type Captures,
  type CompiledPathnames,
  type LocalePrefixMode,
  type PathnamesMap,
} from "../src/index";

export const SEED = 0x0c0ffee;
const CONFIGS_PER_GRAMMAR = 260;
/** The gate fails if the validator accepts fewer configurations than this share. */
const MIN_ACCEPTED_SHARE = 0.3;
const B2_CODES = [
  "segment",
  "optional_not_last",
  "dot_segment",
  "shape",
  "overlap",
  "optional_shadow",
  "unprefixed_overlap",
] as const;

// ---------------------------------------------------------------------------
// Configurations
// ---------------------------------------------------------------------------

type Grammar = "next" | "nuxt";
export interface Config {
  grammar: Grammar;
  locales: string[];
  mode: LocalePrefixMode;
  map: Record<string, Record<string, string>>;
}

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
const VALUE_LITERALS = ["a", "b", "c", "d", "e"];
const PARAMS = ["x", "y"];

function generate(rng: () => number, grammar: Grammar): Config {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const chance = (p: number) => rng() < p;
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
  const map: Record<string, Record<string, string>> = {};
  const pages = 2 + Math.floor(rng() * 4);
  for (let guard = 0; Object.keys(map).length < pages && guard < 50; guard++) {
    const key = template(KEY_LITERALS);
    if (key in map) continue;
    const values: Record<string, string> = {};
    for (const locale of locales) {
      if (!chance(0.55)) continue;
      values[locale] = chance(0.85) ? translate(key) : template(VALUE_LITERALS);
    }
    map[key] = values;
  }
  return { grammar, locales, mode, map };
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

function refParse(path: string, grammar: Grammar): Ref {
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
    else ref.f.push(s);
  }
  return ref;
}

function refMatch(t: Ref, url: string[]): Record<string, string | string[]> | undefined {
  if (url.length === 0) return undefined; // the root is reserved
  const k = t.f.length;
  if (url.length < k) return undefined;
  if (t.tail === 0 && url.length !== k) return undefined;
  if (t.tail === "opt" && url.length > k + 1) return undefined;
  if (t.tail === "rest1" && url.length < k + 1) return undefined;
  const out: Record<string, string | string[]> = {};
  for (let i = 0; i < k; i++) {
    const s = t.f[i]!;
    if (typeof s === "string") {
      if (s !== url[i]) return undefined;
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

const recordText = (config: Config, key: string, locale: string) => config.map[key]![locale] ?? key;

// ---------------------------------------------------------------------------
// The middleware, modelled on design note D.1 (no custom detector; the cookie names
// the locale the browser is in, and is what the redirect writes).
// ---------------------------------------------------------------------------

interface Answer {
  status: 200 | 307;
  location?: string;
  /** the page the request resolved to (for a 307: the page it promised) */
  page?: { key: string; captures: Captures; via: number };
  locale: string;
}

function middleware(
  config: Config,
  c: CompiledPathnames,
  path: string,
  cookie: string,
  asWritten = false,
  detector?: string,
): Answer {
  const { locales, mode } = config;
  const routing = { defaultLocale: locales[0]!, localePrefix: mode };
  const { locale: urlLocale, rest } = splitLocalePrefix(path, locales);
  // `detector`: the app's own `detectLocale` (Next), which may disagree with the prefix:
  // the path is decoded in the prefix's locale and answered in the detector's.
  const locale = detector ?? urlLocale ?? (mode === "as-needed" ? routing.defaultLocale : cookie);
  // The adapter passes `U` (all locales under `never`) and the core decides (B1r item 3:
  // the amended step 4 applies with a prefix too). `asWritten` models design note D.1 as
  // first written, which withheld `U` from a prefixed request: `/en/a/a/d` then passed
  // through to `/a/a/d`, which step 4 redirected a second time.
  const unprefixed = mode === "never" && !(asWritten && urlLocale) ? locales : undefined;
  const r = resolvePath(c, rest, urlLocale ?? locale, unprefixed, locale);
  const page = r && r.t === 0 ? { key: r.key, captures: r.captures, via: r.via } : undefined;
  const want = finishUrl(routing, page ? pathOf(c, page, locale)! : rest, locale);
  return want === path
    ? { status: 200, page, locale }
    : { status: 307, location: want, page, locale };
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

/** Every URL of 1–4 segments over an alphabet, as segment arrays, plus the root. */
function urls(alphabet: readonly string[]): string[][] {
  const out: string[][] = [[]];
  let layer: string[][] = [[]];
  for (let depth = 0; depth < 4; depth++) {
    layer = layer.flatMap((u) => alphabet.map((s) => [...u, s]));
    out.push(...layer);
  }
  return out;
}

const literalsOf = (config: Config) => {
  const set = new Set<string>();
  for (const [key, values] of Object.entries(config.map)) {
    for (const path of [key, ...Object.values(values)]) {
      for (const s of path.split("/").slice(1))
        if (!s.includes("[") && s !== "." && s !== "..") set.add(s);
    }
  }
  return [...set];
};

const same = (a: Captures, b: Record<string, string | readonly string[]>) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** Nuxt's vue-router path for a template (`pages/utils.ts` `getRoutePath`, design note B.6). */
const vuePath = (template: string) =>
  template
    .split("/")
    .map((s) =>
      s.startsWith("[[")
        ? `:${s.slice(2, -2)}?`
        : s.startsWith("[...")
          ? `:${s.slice(4, -1)}(.*)*`
          : s.startsWith("[")
            ? `:${s.slice(1, -1)}()`
            : s,
    )
    .join("/");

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
    try {
      validatePathnames(config.map, config.locales, "@comvi/gate", {
        emptyRest,
        unprefixed: config.mode === "never" ? config.locales : undefined,
      });
    } catch (error) {
      code = (error as { code?: string }).code ?? "unknown";
    }
    if (code) {
      result.rejectedBy[code] = (result.rejectedBy[code] ?? 0) + 1;
      const reason = witness(config, code);
      if (!reason)
        fail(`rejected with "${code}" but the brute-force search finds no reason for it`);
      // A rejected configuration whose every path parses may still be run: does the
      // model find a real defect in it? (Compilation reads validated input only.)
      const texts = Object.entries(config.map).flatMap(([k, v]) => [k, ...Object.values(v)]);
      const parses = texts.every(
        (t) => !Array.isArray(parseTemplate(t, emptyRest)) && !/\/\.\.?(\/|$)/.test(t),
      );
      if (!parses) return;
      if (defects(config).length)
        result.rejectedWithDefect[code] = (result.rejectedWithDefect[code] ?? 0) + 1;
      return;
    }
    result.accepted++;
    const found = defects(config, result);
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
  const alphabet = [...literalsOf(config), "z", "de"];
  const all = urls(alphabet);
  const keys = Object.keys(config.map);
  const refs = new Map<string, Ref>();
  const refOf = (t: string) => {
    let r = refs.get(t);
    if (!r) refs.set(t, (r = refParse(t, grammar)));
    return r;
  };
  const checkedWants = new Set<string>();

  // vue-router tables: per locale N_L, or the union over the locales under `never`.
  const vueTables = emptyRest
    ? new Map(
        (mode === "never" ? ["*"] : locales).map((table) => {
          const records = new Map<string, { path: string; name: string; key: string }>();
          for (const key of keys) {
            for (const locale of table === "*" ? locales : [table]) {
              const text = recordText(config, key, locale);
              if (!records.has(text))
                records.set(text, { path: vuePath(text), name: `${key}@${locale}`, key });
            }
          }
          const routes = [...records.values()].map(({ path, name }) => ({
            path,
            name,
            component: {},
            sensitive: true,
          }));
          return [
            table,
            [createRouterMatcher5(routes, {}), createRouterMatcher4(routes, {})] as const,
          ] as const;
        }),
      )
    : undefined;

  // Next: the file router on the keys; a tree it rejects is skipped.
  let nextOrder:
    Array<{ key: string; match: (p: string) => false | Record<string, unknown> }> | undefined;
  if (!emptyRest) {
    try {
      const sorted = getSortedRoutes(keys);
      const statics = sorted.filter((k) => !k.includes("["));
      const dynamics = sorted.filter((k) => k.includes("["));
      nextOrder = [
        ...statics.map((key) => ({ key, match: (p: string) => (p === key ? {} : false) })),
        ...dynamics.map((key) => ({ key, match: getRouteMatcher(getRouteRegex(key)) as never })),
      ];
    } catch {
      if (result) result.nextSkipped++;
    }
  }

  for (const cookie of locales) {
    // A detector that disagrees with the prefix `/${cookie}` of the second request.
    const other = locales[(locales.indexOf(cookie) + 1) % locales.length]!;
    for (const u of all) {
      const rest = "/" + u.join("/");
      const requests = [rest, `/${cookie}${u.length ? rest : ""}`];
      for (const [path, detector] of [
        ...requests.map((p) => [p, undefined] as const),
        [requests[1]!, other] as const,
      ]) {
        if (result) result.requests++;
        const first = middleware(config, c, path, cookie, false, detector);
        if (first.status === 200) continue;
        const want = first.location!;
        // The target carries no prefix and its first segment is a locale code.
        const prefixed = mode === "always" || (mode === "as-needed" && first.locale !== locales[0]);
        if (!prefixed && locales.includes(want.split("/")[1]!)) {
          if (mode === "never") {
            // The NAMED LIMIT of `never` (matrix row "/en/en/q is TWO redirects"): each
            // response removes ONE recognized prefix (the next segment may be a real one),
            // so a path that begins with k locale codes reaches its page in at most k
            // redirects, each removing one, and the last one stands.
            let k = 0;
            for (const segment of path.split("/").slice(1)) {
              if (!locales.includes(segment)) break;
              k++;
            }
            const chain = [path, want];
            let at = middleware(config, c, want, first.locale, false, detector);
            while (at.status === 307 && chain.length <= k + 1) {
              chain.push(at.location!);
              at = middleware(config, c, at.location!, at.locale, false, detector);
            }
            if (at.status !== 200 || chain.length - 1 > k)
              out.push(
                `(a, never limit) ${path} [cookie ${cookie}] -> ${chain.slice(1).join(" -> ")}: more than ${k} redirect(s) for ${k} leading locale code(s)`,
              );
            if (result) result.neverLimit++;
          } else if (result) result.e2++; // E2 (B.5): `/[category]`, category `de`, `as-needed`
          continue;
        }
        const second = middleware(config, c, want, first.locale, false, detector);
        if (second.status !== 200) {
          out.push(
            `(a) ${path} [cookie ${cookie}${detector ? `, detector ${detector}` : ""}] -> 307 ${want} -> 307 ${second.location}: a second redirect`,
          );
          continue;
        }
        const promised = first.page;
        if (!promised) continue;
        if (
          !second.page ||
          second.page.key !== promised.key ||
          !same(second.page.captures, promised.captures) ||
          second.page.via !== 1
        ) {
          out.push(
            `(c) ${path} [cookie ${cookie}] resolved ${JSON.stringify(promised)}, but ${want} renders ${JSON.stringify(second.page)}`,
          );
          continue;
        }
        if (checkedWants.has(want)) continue;
        checkedWants.add(want);
        const publicPath = pathOf(c, promised, first.locale)!;
        // (d) vue-router at the public path
        if (vueTables) {
          const tables = vueTables.get(mode === "never" ? "*" : first.locale)!;
          for (const [version, matcher] of [
            ["5", tables[0]],
            ["4", tables[1]],
          ] as const) {
            const hit = matcher.resolve(
              { path: publicPath },
              (version === "5" ? START5 : START4) as never,
            );
            const key = hit.name === undefined ? undefined : String(hit.name).split("@")[0];
            const params = Object.fromEntries(
              Object.entries(hit.params).filter(
                ([, v]) => v !== "" && !(Array.isArray(v) && !v.length),
              ),
            );
            if (result) result.vueChecked++;
            if (key !== promised.key || !same(promised.captures, params as never)) {
              out.push(
                `(d) vue-router ${version} at ${publicPath} (${first.locale}) picks ${String(hit.name)} ${JSON.stringify(hit.params)}; the matcher promised ${JSON.stringify(promised)}`,
              );
            }
          }
        }
        // (e) Next at the canonical path
        if (nextOrder) {
          const canonical = canonicalOf(c, promised);
          const hit = nextOrder.find((route) => route.match(canonical));
          if (result) result.nextChecked++;
          if (!hit || hit.key !== promised.key) {
            out.push(
              `(e) Next at ${canonical} picks ${hit?.key}; the matcher promised ${promised.key}`,
            );
          }
        }
      }
    }
  }

  // (f) round trip: every identity whose canonical path the keys give back to it.
  for (const u of all) {
    if (!u.length) continue;
    const canonical = "/" + u.join("/");
    for (const key of keys) {
      const captures = refMatch(refOf(key), u);
      if (!captures) continue;
      const owner = resolveHref(c, canonical);
      if (!owner || owner.key !== key || !same(owner.captures, captures)) continue;
      for (const locale of locales) {
        if (result) result.roundTrips++;
        const localized = pathOf(c, { key, captures }, locale)!;
        const back = resolvePath(c, localized, locale);
        if (
          back &&
          back.t === 0 &&
          back.key === key &&
          same(back.captures, captures) &&
          back.via === 1
        )
          continue;
        // E1, by its own definition: a higher-ranked record of another page matches.
        const segments = localized.split("/").slice(1);
        const mine = refRank(refOf(recordText(config, key, locale)));
        const e1 = keys.some((other) => {
          if (other === key) return false;
          const t = refOf(recordText(config, other, locale));
          return refMatch(t, segments) !== undefined && refCompare(refRank(t), mine) > 0;
        });
        if (e1) {
          if (result) result.e1++;
          continue;
        }
        out.push(
          `(f) ${key} ${JSON.stringify(captures)} in ${locale} is ${localized}, read back as ${JSON.stringify(back)}`,
        );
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
          first.status === 200 ? first : middleware(config, c, first.location!, first.locale);
        return end.page
          ? JSON.stringify([end.page.key, Object.entries(end.page.captures).sort()])
          : "none";
      });
      if (new Set(pages).size > 1)
        out.push(
          `(h) ${path} under never is ${locales.map((l, i) => `${pages[i]} [cookie ${l}]`).join(", ")}`,
        );
    }
  }

  if (routingWork.capped !== capped)
    out.push(`(b) the fixed point reached its hop bound ${routingWork.capped - capped} time(s)`);
  return out;
}

/** A brute-force reason for a rejection, independent of the validator; `undefined` if none. */
function witness(config: Config, code: string): string | undefined {
  const { locales, grammar, mode } = config;
  const keys = Object.keys(config.map);
  const texts = keys.flatMap((k) => [k, ...Object.values(config.map[k]!)]);
  const all = urls([...literalsOf(config), "z"]).filter((u) => u.length);
  const pairWitness = (a: string, b: string, test: (ra: number[], rb: number[]) => boolean) => {
    const ta = refParse(a, grammar);
    const tb = refParse(b, grammar);
    if (!test(refRank(ta), refRank(tb))) return undefined;
    return all.find((u) => refMatch(ta, u) && refMatch(tb, u))?.join("/");
  };
  const namespaces = ["", ...locales];
  switch (code) {
    case "segment": {
      const ok =
        grammar === "next"
          ? /^\[(\.\.\.)?\w+\]$|^\[\[\.\.\.\w+\]\]$/
          : /^\[(\.\.\.)?\w+\]$|^\[\[\w+\]\]$/;
      return texts.find((t) => {
        const segments = t.split("/");
        const names = segments.filter((x) => x.includes("[")).map((x) => x.replace(/[[\].]/g, ""));
        return (
          segments.some((x) => /[[\]]/.test(x) && !ok.test(x)) ||
          new Set(names).size !== names.length
        );
      });
    }
    case "optional_not_last":
      return texts.find((t) =>
        t
          .split("/")
          .slice(1, -1)
          .some((s) => /^\[(\[|\.\.\.)/.test(s)),
      );
    case "dot_segment":
      return texts.find((t) => t.split("/").some((s) => s === "." || s === ".."));
    case "shape":
      for (const key of keys) {
        for (const value of Object.values(config.map[key]!)) {
          const k = key.split("/");
          const v = value.split("/");
          const dynamicKey = key.includes("[");
          if (!dynamicKey && !value.includes("[")) continue;
          if (
            k.length !== v.length ||
            k.some((s, i) => (s.includes("[") || v[i]!.includes("[")) && s !== v[i])
          )
            return `${key} -> ${value}`;
        }
      }
      return undefined;
    case "duplicate":
    case "overlap":
    case "optional_shadow":
      for (const ns of namespaces) {
        for (let i = 0; i < keys.length; i++) {
          for (let j = 0; j < i; j++) {
            const a = ns ? recordText(config, keys[i]!, ns) : keys[i]!;
            const b = ns ? recordText(config, keys[j]!, ns) : keys[j]!;
            const w =
              code === "optional_shadow"
                ? pairWitness(a, b, (ra, rb) => {
                    const d = ra.findIndex((x, n) => x !== rb[n]);
                    return d >= 0 && ra[d]! * rb[d]! === 2;
                  })
                : pairWitness(a, b, (ra, rb) => refCompare(ra, rb) === 0);
            if (w) return `${a} and ${b} at /${w}`;
          }
        }
      }
      return undefined;
    case "unprefixed_overlap": {
      if (mode !== "never") return undefined;
      // The shared table: every locale's records and the keys (`""`, B1r item 4). A pair of
      // pages in two of its namespaces meeting at a URL is a reason unless the higher-ranked
      // one is the same text in both namespaces (its page's record in both).
      const spaces = ["", ...locales];
      const rec = (k: string, ns: string) => (ns ? recordText(config, k, ns) : k);
      for (const l1 of spaces) {
        for (const l2 of spaces) {
          for (const k1 of keys) {
            for (const k2 of keys) {
              if (l1 === l2 || k1 === k2) continue;
              const a = rec(k1, l1);
              const b = rec(k2, l2);
              const w = pairWitness(a, b, () => true);
              if (!w) continue;
              const order = refCompare(
                refRank(refParse(a, grammar)),
                refRank(refParse(b, grammar)),
              );
              const top = order > 0 ? k1 : k2;
              if (order === 0 || rec(top, l1) !== rec(top, l2))
                return `${a} (${l1 || "key"}) and ${b} (${l2 || "key"}) at /${w}`;
            }
          }
        }
      }
      return undefined;
    }
    case "value_is_key":
      return keys.find((k) =>
        Object.values(config.map[k]!).some((v) => v !== k && !v.includes("[") && keys.includes(v)),
      );
    case "locale_segment":
      return texts.find((t) => locales.includes(t.split("/")[1]!));
    default:
      return undefined;
  }
}

export function corpus(): Config[] {
  const rng = mulberry32(SEED);
  const out: Config[] = [
    CODEX_LOOP,
    OWNER_CHAIN,
    NEVER_PREFIXED,
    DETECTOR_SPLIT,
    NEVER_DISPLACED_KEY,
  ];
  for (const grammar of ["next", "nuxt"] as const) {
    for (let i = 0; i < CONFIGS_PER_GRAMMAR; i++) out.push(generate(rng, grammar));
  }
  return out;
}

describe("the property gate (design note F.2 #1)", () => {
  const result = runGate(corpus());

  it("a-f hold on every accepted configuration", () => {
    expect(result.failures, result.failures.join("\n")).toEqual([]);
  });

  it("the corpus is not vacuous: enough accepted, every B.2 code thrown, both routers consulted", () => {
    const summary = JSON.stringify({ ...result, failures: result.failures.length }, null, 1);
    expect(result.accepted / result.configs, summary).toBeGreaterThanOrEqual(MIN_ACCEPTED_SHARE);
    for (const code of B2_CODES)
      expect(result.rejectedBy[code] ?? 0, `${code}\n${summary}`).toBeGreaterThan(0);
    expect(result.vueChecked, summary).toBeGreaterThan(1000);
    expect(result.nextChecked, summary).toBeGreaterThan(1000);
    expect(result.e1, summary).toBeGreaterThan(0);
    expect(result.e2, summary).toBeGreaterThan(0);
    expect(result.neverLimit, summary).toBeGreaterThan(0);
  });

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

  it("Codex's four-page loop is rejected by the shape rule, and is a real loop", () => {
    expect(() =>
      validatePathnames(CODEX_LOOP.map, CODEX_LOOP.locales, "@comvi/gate", { emptyRest: false }),
    ).toThrow(/must keep the shape of its key/);
    expect(defects(CODEX_LOOP).length).toBeGreaterThan(0);
  });
});
