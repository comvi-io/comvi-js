// GENERATED from packages/locale-routing/src/validate.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import {
  compareRank,
  encodePath,
  parseTemplate,
  rankOf,
  routingWork,
  type Template,
} from "./pathnames";

// ---------------------------------------------------------------------------
// Configuration errors: ONE table of codes, the same texts in both frameworks.
// `tests/config-errors.test.ts` walks this table and fails for a code that no
// fixture throws, so a new error cannot land without its test.
// ---------------------------------------------------------------------------

export const ROUTING_ERRORS = {
  unknown_key: "is not an option",
  invalid_value: "must be one of",
  default_locale: "must be one of `locales`",
  locale_chars: 'must be letters and digits, joined by single "-" or "_"',
  locale_case: "differs from another locale only in case",
  later: "is not available yet: it arrives in a later 0.8 release",
  not_absolute: 'must start with "/"',
  trailing_slash: 'must not end with "/"',
  root: 'cannot be "/": the root path is not translated',
  query_or_hash: 'must not contain "?" or "#"',
  encoded: 'must be readable text, not percent-encoded: it contains "%"',
  empty_segment: 'must not contain "//"',
  reserved_char: 'must not contain "(", ")", ":", "*" or a backslash',
  unsafe_char:
    "must not contain whitespace, a control character, U+FFFD or a lone surrogate: a URL does not carry it unchanged",
  key_chars: 'may use only A–Z, a–z, 0–9 and ".", "_", "~", "-" in a literal segment',
  page_not_object: "must be an object of locales",
  locale_value: "must be a non-empty string",
  unknown_locale: "names a locale that is not in `locales`",
  locale_segment: "must not start with a locale code",
  duplicate: "is the same path as another page in this locale",
  value_is_key: "is the key of another page",
  segment: "has a segment outside the grammar",
  optional_not_last: "may have one variable-length segment, and only as the last one",
  dot_segment: 'must not have a "." or ".." segment',
  shape: "must keep the shape of its key",
  overlap: "matches the same URLs as another page with the same rank",
  optional_shadow: "is always outranked by another page that adds an optional last segment",
  unprefixed_overlap:
    "matches the same unprefixed URLs as another page in another locale that shares the route table",
  unprefixed_shadow:
    "outranks another page in this locale for parameter values where their keys do not, so one unprefixed URL would be two pages",
  unprefixed_false:
    'cannot be `false` where locales share one unprefixed route table (`localePrefix: "never"`): one URL serves every locale there',
  all_false: "is `false` in every locale",
  false_param:
    "is `false` and starts with a parameter: a page outside i18n starts with a literal segment, so that neither a locale prefix nor a localized page can take its URLs",
  false_overlap:
    "is `false`: its one unprefixed URL is read in every locale, and another page's record meets it at the same rank or outranks it in some locales only",
  href_template: "is not a key of `pathnames`: a `pathname` with brackets names a page by its key",
  param_missing: "has no value for the required parameter",
  param_value:
    'gives a parameter an empty, "." or ".." segment, which a URL drops or resolves away',
  param_kind:
    "gives a list to a single parameter, a string to a catch-all, or a value that is not a string",
  param_unknown: "translates a parameter its key does not have",
  slash_mismatch:
    "differs from the framework's own trailing-slash setting, which redirects every URL that disagrees",
  prefix_value:
    'must be one segment after "/": letters and digits, joined by single "-", "_" or "."',
  prefix_taken: "is the code or the prefix of another locale (compared without case)",
  domain_entry: "must be an object with `domain`, `defaultLocale` and a non-empty `locales`",
  domain_host: "must be a host name with an optional port, without a scheme or a path",
  domain_duplicate: "is the host of another domain (compared without case)",
  domain_missing: "is in no domain: with `domains`, every locale is served by one",
  domain_static:
    "cannot be used with a static build, which has no server to read the request's host",
  domain_default_false:
    "cannot be `false`: the locale is a default without a prefix, and with `domains` those defaults share one unprefixed route table",
  use_place:
    "is middleware-only: put it in `createMiddleware`'s `use`, not the routing's (the client would ship its code)",
  link_origin:
    "must be the app's origin (`https://example.com`) without `domains`, and absent with them: the `Link` header is never built from request headers",
  use_missing:
    "is set, but `use` does not have the function that implements it: import it from the same entry and add it",
  no_url:
    'has no URL in that locale: the page is `false` there, or its URL there is another page\'s, or the href is ""',
} as const;

export type RoutingErrorCode = keyof typeof ROUTING_ERRORS;

/**
 * What to change, after the entries a message names: development text only, dropped from
 * Next's production build with {@link ROUTING_ERRORS}.
 */
const ROUTING_FIXES: Partial<Record<RoutingErrorCode, string>> = {
  segment:
    ": a parameter is a whole segment, `[name]` or `[...name]`, plus `[[...name]]` in Next or `[[name]]` in Nuxt, each name used once",
  shape: ". A translation may only rename literal segments",
  key_chars: ": rename the folder and write the readable text in the locale's value",
  overlap: ": change a literal segment of one of them so that one URL belongs to one page",
  optional_shadow: ": drop the optional segment or give the two pages different literal segments",
  unprefixed_overlap:
    ": give the two pages paths that do not overlap, or the same path in both locales for the page that wins",
  unprefixed_shadow:
    ": list the outranking page under the other page's key path, translate the literal segment that tells the two pages apart to the same value as in the key, or give the pages paths that do not overlap",
  all_false: ": write `false` for the page to take it out of i18n, or remove the page",
  false_overlap:
    ": give that page the same path in every locale and as its key, or paths that do not meet",
  slash_mismatch: ": set both to the same value",
  domain_static: ": build for a server, or remove the domains",
};

/** Defined by `@comvi/next`'s two builds; absent elsewhere. */
declare const __DEV__: boolean | undefined;

/**
 * An `Error` with the table's `code`, opening with the adapter's package name (the
 * repo's message-prefix rule): `where` names the option, `detail` ends the sentence.
 */
export function routingError(
  pkg: string,
  code: RoutingErrorCode,
  where: string,
  detail = "",
): Error {
  // The full sentence where `__DEV__` is unset (Nuxt's module, tests) or true (Next's
  // development build); the code alone in Next's production build (routing contract 5.12),
  // where this table would otherwise ship to the Edge.
  const dev = import.meta.dev !== false;
  const text = dev ? ROUTING_ERRORS[code] : "(" + code + ")";
  const fix = dev ? ROUTING_FIXES[code] || "" : "";
  const error = new Error("[" + pkg + "] " + where + " " + text + detail + fix + ".") as Error & {
    code: RoutingErrorCode;
  };
  error.code = code;
  return error;
}

/** How the adapter reads templates. */
export interface ValidateOptions {
  /** `[...name]` also matches zero segments, and the grammar is Nuxt's (`[[name]]`, no `[[...name]]`). */
  emptyRest: boolean;
  /** The locales that share one unprefixed route table (B.1 `U`): all under `never`. */
  unprefixed?: readonly string[];
  /**
   * 5.6: the custom prefixes; a key or value may not start with one either (2.2). The codes
   * stay forbidden too: `/en-GB/…` with `{ "en-GB": "/uk" }` is no page path.
   */
  prefixes?: Readonly<Record<string, string>>;
  /**
   * 5.4: the domains and the top `defaultLocale`, so that a `false` for a default
   * without a prefix names the domain(s) it is the default of (`domain_default_false`).
   */
  domains?: readonly { readonly domain: string; readonly defaultLocale: string }[];
  defaultLocale?: string;
}

/** The URL lengths (in segments) a template matches; the root (length 0) is never matched. */
const lengths = (t: Template): [number, number] => {
  const k = t.f.length;
  return [Math.max(t.t === 2 ? k + 1 : k, 1), t.t === 0 ? k : t.t === 1 ? k + 1 : Infinity];
};

/** The captures of a template at a URL of encoded segments (a tail joined by "/"), or undefined. */
function capture(t: Template, url: string[]): Record<string, string> | undefined {
  const k = t.f.length;
  const n = url.length;
  if (n < (t.t === 2 ? k + 1 : k) || (n > k && !t.t) || (n > k + 1 && t.t === 1)) return;
  const c: Record<string, string> = Object.create(null);
  for (let i = 0; i < k; i++) {
    const s = t.f[i]!;
    if (typeof s !== "string") c[s.n] = url[i]!;
    else if (s !== url[i]) return;
  }
  if (n > k) c[t.n] = url.slice(k).join("/");
  return c;
}

/** A template filled with captures, as segments. */
const fillT = (t: Template, c: Record<string, string>): string[] => [
  ...t.f.map((s) => (typeof s === "string" ? s : c[s.n]!)),
  ...(c[t.n] !== undefined && t.t ? c[t.n]!.split("/") : []),
];

/** Do two templates match at least one common URL? */
export function intersects(a: Template, b: Template): boolean {
  if (import.meta.dev !== false) routingWork.pairs++;
  const [aLo, aHi] = lengths(a);
  const [bLo, bHi] = lengths(b);
  if (Math.max(aLo, bLo) > Math.min(aHi, bHi)) return false;
  for (let i = 0; i < a.f.length && i < b.f.length; i++) {
    const x = a.f[i];
    const y = b.f[i];
    if (typeof x === "string" && typeof y === "string" && x !== y) return false;
  }
  return true;
}

/**
 * Check a `pathnames` map against the grammar of routing contract 2.2 and the rules of
 * design note B.2, and throw the first violation, naming the key, the locale and, for a
 * pair, the other entry. Without `opts` (an adapter that does not route `[param]`
 * segments yet) a bracket throws `later`, never read as literal text.
 *
 * `false` (5.3): a page `false` is outside i18n and its record is its key in every locale; a
 * locale `false` has no record of the page (the key is displaced there). A locale on the shared
 * unprefixed table (`opts.unprefixed`) cannot be `false` (`unprefixed_false`), and a page
 * cannot be `false` in every locale (`all_false`).
 */
export function validatePathnames(
  pathnames: unknown,
  locales: readonly string[],
  pkg: string,
  opts?: ValidateOptions,
): void {
  if (pathnames === undefined) return;
  if (typeof pathnames !== "object" || pathnames === null || Array.isArray(pathnames)) {
    throw routingError(pkg, "page_not_object", "`pathnames`");
  }
  const map = pathnames as Record<string, unknown>;
  const parse = (path: string, where: string, key?: boolean): Template => {
    if (!path.startsWith("/")) throw routingError(pkg, "not_absolute", where);
    // A literal must survive URL serialization unchanged except percent-encoding (B1r2
    // item 2): a lone surrogate becomes U+FFFD, controls and outer spaces are dropped. U+FFFD,
    // every whitespace and C0/C1 control are rejected too.
    if (
      // eslint-disable-next-line no-control-regex -- the control characters are the rule
      /[\s\u0000-\u001F\u007F-\u009F\uFEFF\uFFFD]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
        path,
      )
    )
      throw routingError(pkg, "unsafe_char", where);
    if (path === "/") throw routingError(pkg, "root", where);
    if (path.endsWith("/")) throw routingError(pkg, "trailing_slash", where);
    if (/[?#]/.test(path)) throw routingError(pkg, "query_or_hash", where);
    if (path.includes("%")) throw routingError(pkg, "encoded", where);
    if (path.includes("//")) throw routingError(pkg, "empty_segment", where);
    if (!opts && /[[\]]/.test(path)) {
      throw routingError(pkg, "later", where, ": `[param]` segments in `pathnames`");
    }
    if (/[():*\\]/.test(path)) throw routingError(pkg, "reserved_char", where);
    const segments = path.split("/");
    // A key is a folder name and the path Next's file router dispatches: its literal
    // segments stay in the characters our encoded rewrite and Next's route regex read alike
    // (B1r item 5). Values stay free (`/über-uns`).
    const odd = key && segments.find((s) => !/[[\]]/.test(s) && /[^\w.~-]/.test(s));
    if (odd) throw routingError(pkg, "key_chars", where, ` ("${odd}")`);
    if (segments.some((s) => s === "." || s === ".."))
      throw routingError(pkg, "dot_segment", where);
    const first = segments[1]!;
    // The prefix is read in any case (B1r2 item 5), in every mode (under `never` too, where a
    // leading locale code is read as a prefix and removed): so is this rule (B1r3).
    const code = locales.find((l) => l.toLowerCase() === first.toLowerCase());
    // 5.6: a custom prefix is named as one (review N10)
    const prefixOwner = locales.find(
      (l) =>
        typeof opts?.prefixes?.[l] === "string" &&
        opts.prefixes[l]!.slice(1).toLowerCase() === first.toLowerCase(),
    );
    if (code !== undefined || prefixOwner !== undefined)
      throw routingError(
        pkg,
        "locale_segment",
        where,
        code === undefined
          ? ` ("${first}", the custom prefix of "${prefixOwner}")`
          : code === first
            ? ` ("${first}")`
            : ` ("${first}", the locale "${code}")`,
      );
    const t = parseTemplate(path, !!opts && opts.emptyRest);
    if (Array.isArray(t)) throw routingError(pkg, t[0], where, t[1]);
    // Nuxt's `/[[x]]` alone matches "/" (B1r item 12: no route can keep it off the index page
    // without tying with `/[x]`); `/[x]` is the same page minus the root.
    if (!t.f.length && t.t === 1)
      throw routingError(
        pkg,
        "root",
        where,
        ": an optional segment alone matches it; write `[" + t.n + "]`",
      );
    return t;
  };
  const keyAt = (key: string) => `\`pathnames["${key}"]\``;
  const at = (key: string, locale: string) => `\`pathnames["${key}"]["${locale}"]\``;
  // Each page's template as a key and in each locale (its record, B.1), and the text.
  const keys = Object.keys(map);
  const tpl = new Map<string, Template>();
  /** The page's record in a locale (B.1); `undefined` where the locale is `false`. */
  const recordOf = (key: string, locale: string): string | undefined => {
    const value = (map[key] || {}) as Record<string, string | false | undefined>;
    // own entries only: a locale code may be a prototype name (`constructor`)
    const own = Object.prototype.hasOwnProperty.call(value, locale) ? value[locale] : undefined;
    return own === false ? undefined : (own ?? key);
  };
  for (const key of keys) {
    const keyT = parse(key, keyAt(key), true);
    tpl.set(key, keyT);
    const byLocale = map[key];
    // Next's `app/[locale]` is a dynamic first segment: it takes every URL a page outside it
    // would match with a parameter first (a build error, or the locale's pages win).
    if (byLocale === false) {
      if (typeof keyT.f[0] !== "string") throw routingError(pkg, "false_param", keyAt(key));
      continue;
    }
    if (typeof byLocale !== "object" || byLocale === null || Array.isArray(byLocale)) {
      throw routingError(pkg, "page_not_object", keyAt(key));
    }
    let off = 0;
    for (const locale in byLocale as Record<string, unknown>) {
      if (!locales.includes(locale)) throw routingError(pkg, "unknown_locale", at(key, locale));
      const value = (byLocale as Record<string, unknown>)[locale];
      if (value === false) {
        if (opts && opts.unprefixed && opts.unprefixed.includes(locale)) {
          // with domains: a default without a prefix, named (a locale that is no domain's or the
          // top default may be `false`; under `never` every locale shares the table)
          const owners = [
            ...(locale === opts.defaultLocale ? ["the top `defaultLocale`"] : []),
            ...(opts.domains || [])
              .filter((d) => d.defaultLocale === locale)
              .map((d) => "the default of `" + d.domain + "`"),
          ];
          if (opts.domains && opts.domains.length && owners.length)
            throw routingError(
              pkg,
              "domain_default_false",
              at(key, locale),
              " (" + owners.join(", ") + ")",
            );
          throw routingError(pkg, "unprefixed_false", at(key, locale));
        }
        off++;
        continue;
      }
      if (typeof value !== "string" || value === "")
        throw routingError(pkg, "locale_value", at(key, locale));
      tpl.set(value, parse(value, at(key, locale)));
      // R1 (shape): a translation renames literal segments only. A key without a
      // parameter may have any literal value.
      if (keyT.f.some((s) => typeof s !== "string") || keyT.t || /[[\]]/.test(value)) {
        const k = key.split("/");
        const v = value.split("/");
        for (let i = 1; i < k.length || i < v.length; i++) {
          const literal = (s?: string) => s !== undefined && !s.startsWith("[");
          if (!(literal(k[i]) && literal(v[i])) && k[i] !== v[i]) {
            const q = (s?: string) => (s === undefined ? "absent" : `"${s}"`);
            throw routingError(
              pkg,
              "shape",
              `${at(key, locale)} ("${value}")`,
              `: segment ${i} is ${q(k[i])} in the key and ${q(v[i])} here`,
            );
          }
        }
      }
    }
    if (locales.length && off === locales.length) throw routingError(pkg, "all_false", keyAt(key));
  }
  const encodedKeys = new Set(keys.map(encodePath));
  for (const key of keys) {
    for (const [locale, value] of Object.entries(map[key] || {})) {
      if (
        typeof value === "string" &&
        !/[[\]]/.test(value) &&
        encodePath(value) !== encodePath(key) &&
        encodedKeys.has(encodePath(value))
      ) {
        throw routingError(pkg, "value_is_key", `${at(key, locale)} ("${value}")`);
      }
    }
  }
  const rec = (key: string, ns: string) => (ns ? recordOf(key, ns) : key);
  // A locale `false` has no record of the page: it is in no index and meets no record (and
  // never in the shared table: `unprefixed_false` above).
  // B1r3: pairs are examined only where two records CAN meet. A literal record meets a
  // literal of the same encoded text or a pattern; two templates whose first segments are
  // different literals never meet. So each namespace's records are bucketed by their first
  // literal segment (a pattern with a leading parameter or catch-all goes to `*`, which meets
  // everything), and a record is compared with its compatible buckets only, in the original
  // order (the first error reported is unchanged).
  type Ix = Map<string, Map<number, number[]>>;
  const store = (t: Template): string[] =>
    !t.t && t.f.every((x) => typeof x === "string")
      ? ["=" + t.f.join("/"), "<" + t.f[0]]
      : typeof t.f[0] === "string"
        ? [">" + t.f[0]]
        : ["*"];
  const index = (spaces: readonly string[]): Ix => {
    const ix: Ix = new Map();
    spaces.forEach((ns, n) =>
      keys.forEach((key, j) => {
        const r = rec(key, ns);
        if (r !== undefined)
          for (const b of store(tpl.get(r)!)) {
            let byKey = ix.get(b);
            if (!byKey) ix.set(b, (byKey = new Map()));
            let list = byKey.get(j);
            if (!list) byKey.set(j, (list = []));
            list.push(n);
          }
      }),
    );
    return ix;
  };
  /** The [key index, namespace indexes] that may meet template `t`, in key order. */
  const near = (t: Template, ix: Ix, spaces: number): Array<[number, number[]]> => {
    const lit = !t.t && t.f.every((x) => typeof x === "string");
    const first = t.f[0];
    if (typeof first !== "string") {
      const every = Array.from({ length: spaces }, (_, n) => n);
      return keys.map((_, j) => [j, every]);
    }
    const out: Array<[number, number[]]> = [];
    for (const b of [lit ? "=" + t.f.join("/") : "<" + first, ">" + first, "*"])
      for (const entry of ix.get(b) || []) out.push(entry);
    return out.sort((x, y) => x[0] - y[0]);
  };
  // Pairs in one namespace: the keys (`""`) and each locale's records.
  const seen = new Map<string, string>();
  for (const locale of ["", ...locales]) {
    const ix = index([locale]);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;
      const path = rec(key, locale);
      if (path === undefined) continue;
      const where = locale ? `${keyAt(key)} in "${locale}" ("${path}")` : keyAt(key);
      const other = seen.get(`${locale}\n${encodePath(path)}`);
      if (other !== undefined) throw routingError(pkg, "duplicate", where, ` (${keyAt(other)})`);
      seen.set(`${locale}\n${encodePath(path)}`, key);
      for (const [j] of near(tpl.get(path)!, ix, 1)) {
        if (j >= i) break;
        const otherKey = keys[j]!;
        const otherPath = rec(otherKey, locale);
        if (otherPath !== undefined)
          checkPair(
            path,
            otherPath,
            where,
            locale ? `${keyAt(otherKey)} in "${locale}" ("${otherPath}")` : keyAt(otherKey),
          );
      }
    }
  }
  // Two locales that share the unprefixed route table (B.2 `unprefixed_overlap`). The keys
  // (`""`) are a member of that table too: a key every locale displaces is still read
  // there (A.1 step 3), so it must not overlap another page's record in another locale
  // (B1r item 4: else one unprefixed URL is two pages, by the cookie). A page outside i18n
  // (5.3) has ONE unprefixed URL in every mode, read in whichever locale the request selects:
  // in the other modes its pairs are checked over every locale (`only`).
  const never = !!(opts && opts.unprefixed && opts.unprefixed.length);
  const outside = new Set(keys.filter((k) => map[k] === false));
  const only = !never && outside.size > 0;
  const shared = never ? ["", ...opts!.unprefixed!] : only ? ["", ...locales] : [];
  const inNs = (ns: string) => (ns ? `in "${ns}"` : "as a key");
  // One index over the union of the shared namespaces (B1r3): per record of `l1`, its
  // compatible records in every other namespace at once. The violation reported is the one
  // the loops `l1, l2, k1, k2` (in that order) meet first, as before.
  const union = index(shared);
  const met = new Map<string, number>();
  shared.forEach((l1, n1) => {
    let first: [number, number, number] | undefined;
    keys.forEach((k1, i1) => {
      const r1 = rec(k1, l1);
      if (r1 === undefined) return;
      const a = tpl.get(r1)!;
      for (const [i2, spaces] of near(a, union, shared.length)) {
        if (i2 === i1) continue;
        const k2 = keys[i2]!;
        if (only && !outside.has(k1) && !outside.has(k2)) continue;
        for (const n2 of spaces) {
          if (n2 === n1) continue;
          const l2 = shared[n2]!;
          const r2 = rec(k2, l2);
          if (r2 === undefined) continue;
          // The same two texts meet the same way in every namespace pair: examined once.
          const pair = r1 + "\n" + r2;
          let order = met.get(pair);
          if (order === undefined) {
            const b = tpl.get(r2)!;
            met.set(pair, (order = intersects(a, b) ? compareRank(rankOf(a), rankOf(b)) : NaN));
          }
          if (Number.isNaN(order)) continue; // they do not meet
          // the winner must be the same record in both (a locale `false` has none: it differs)
          const w1 = rec(order < 0 ? k1 : k2, l1);
          const w2 = rec(order < 0 ? k1 : k2, l2);
          if (
            order === 0 ||
            w1 === undefined ||
            w2 === undefined ||
            encodePath(w1) !== encodePath(w2)
          ) {
            const at: [number, number, number] = [n2, i1, i2];
            if (!first || (n2 - first[0] || i1 - first[1] || i2 - first[2]) < 0) first = at;
          }
        }
      }
    });
    if (first) {
      const [n2, i1, i2] = first;
      const [k1, k2, l2] = [keys[i1]!, keys[i2]!, shared[n2]!];
      if (only) {
        // a prefixed mode: the pair is a page outside i18n and a page whose record differs
        const [other, ns] = outside.has(k1) ? [k2, l2] : [k1, l1];
        throw routingError(
          pkg,
          "false_overlap",
          keyAt(outside.has(k1) ? k1 : k2),
          ` (${keyAt(other)} ${inNs(ns)}, "${rec(other, ns)}")`,
        );
      }
      throw routingError(
        pkg,
        "unprefixed_overlap",
        `${keyAt(k1)} ${inNs(l1)} ("${rec(k1, l1)}")`,
        ` (${keyAt(k2)} ${inNs(l2)}, "${rec(k2, l2)}")`,
      );
    }
  });
  // Under `never` the public-winner hop of the fixed point (B.3) runs in the cookie's
  // locale: where a page outranks another in a locale's records, it must outrank it among
  // the keys for the SAME parameter values, or one unprefixed URL is two pages by cookie
  // (B1r: `/blog/[slug]` → de `/artikel/[slug]` with `/blog/new` → de `/artikel/neu`:
  // `/blog/neu` is the blog page in English and the "new" page in German). Checked on the
  // most general URL of the two records' intersection, one per length.
  for (const l of (opts && opts.unprefixed) || []) {
    const ix = index([l]);
    for (const lowKey of keys) {
      const low = tpl.get(recordOf(lowKey, l)!)!;
      for (const [h] of near(low, ix, 1)) {
        const highKey = keys[h]!;
        const high = tpl.get(recordOf(highKey, l)!)!;
        if (
          lowKey === highKey ||
          !intersects(low, high) ||
          compareRank(rankOf(high), rankOf(low)) >= 0
        )
          continue;
        for (let n = 1; n <= Math.max(low.f.length, high.f.length) + 1; n++) {
          const url: string[] = [];
          for (let i = 0; i < n; i++) {
            const a = high.f[i];
            const b = low.f[i];
            url.push(typeof a === "string" ? a : typeof b === "string" ? b : "\0" + i);
          }
          const c = capture(low, url);
          const inLocale = capture(high, url);
          if (!c || !inLocale) continue;
          const canonical = fillT(tpl.get(lowKey)!, c);
          const inKeys = capture(tpl.get(highKey)!, canonical);
          if (!inKeys || JSON.stringify(inKeys) !== JSON.stringify(inLocale)) {
            // The key the outranking page would need (when the shadow is one concrete path).
            const key = "/" + canonical.join("/");
            const hint = key.includes("\0") ? "" : `; as the key "${key}" it would not`;
            throw routingError(
              pkg,
              "unprefixed_shadow",
              `${keyAt(highKey)} in "${l}" ("${recordOf(highKey, l)}")`,
              ` (${keyAt(lowKey)}, "${recordOf(lowKey, l)}"${hint})`,
            );
          }
        }
      }
    }
  }

  function checkPair(path: string, otherPath: string, where: string, other: string) {
    const a = tpl.get(path)!;
    const b = tpl.get(otherPath)!;
    if (!intersects(a, b)) return;
    const ra = rankOf(a);
    const rb = rankOf(b);
    const order = compareRank(ra, rb);
    if (order === 0) {
      throw routingError(pkg, "overlap", where, ` (${other})`);
    }
    // The first difference is the end of one and a final `[[name]]` of the other: the
    // longer one wins at every URL of the shorter, so the shorter could never render.
    let i = 0;
    while (ra[i] === rb[i]) i++;
    if (ra[i]! * rb[i]! === 2) {
      const [loser, winner] = ra[i] === 1 ? [where, other] : [other, where];
      throw routingError(pkg, "optional_shadow", loser, ` (${winner})`);
    }
  }
}

/**
 * Routing contract 5.7: a framework that redirects by its own trailing-slash setting
 * (next.config `trailingSlash`) runs that redirect before the routing sees the request, so
 * it must agree with `trailingSlash`, or every generated URL takes one more hop.
 * `framework` undefined: not known here (or it redirects nothing), nothing to check. `ours`
 * undefined is "as written", which agrees only with a framework that adds no slash: the
 * framework's `true` with ours unset is a mismatch too. `setting` names
 * the framework's option in the message.
 */
export function checkFrameworkSlash(
  pkg: string,
  ours: boolean | undefined,
  framework: boolean | undefined,
  setting: string,
): void {
  if (framework === undefined || ours === framework || (ours === undefined && !framework)) return;
  throw routingError(
    pkg,
    "slash_mismatch",
    "`trailingSlash` (" + (ours === undefined ? "unset" : ours) + ")",
    " (" +
      setting +
      ": " +
      framework +
      (ours === undefined ? "; set `trailingSlash: true` in the routing" : "") +
      ")",
  );
}

/**
 * Routing contract 5.1: the URL a server redirect goes to. `""` (the href has no URL in that
 * locale, or is the `""` a path function returns for "no URL") is a bug, not a redirect to
 * nowhere: `no_url`, `where` naming the href and the locale.
 */
export function requireUrl(pkg: string, url: string, where: string): string {
  if (url === "") throw routingError(pkg, "no_url", where);
  return url;
}

/**
 * One URL segment: a locale code's characters (`locale_chars`) plus an inner `.` (5.7's
 * `/v1.2`); never `.` or `..`, no dot at an edge.
 */
const SEGMENT = /^[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*$/;

/**
 * Routing contract 5.6: `localePrefixes` maps a configured locale to ONE segment after `/`,
 * URL-safe by the character rule of a locale code, never empty; unique without case, and not
 * the code of another locale in any case (its own code is allowed). `prefix`: how the app wrote
 * the options' place (`"comvi."` in Nuxt). Undefined: nothing to check.
 */
export function checkLocalePrefixes(
  prefixes: unknown,
  locales: readonly string[],
  pkg: string,
  prefix = "",
): void {
  if (prefixes === undefined) return;
  const at = (key?: string) =>
    "`" + prefix + "localePrefixes" + (key === undefined ? "" : '["' + key + '"]') + "`";
  if (typeof prefixes !== "object" || prefixes === null || Array.isArray(prefixes))
    throw routingError(pkg, "page_not_object", at());
  const taken = new Map<string, string>();
  for (const l of locales) taken.set(l.toLowerCase(), l);
  const seen = new Map<string, string>();
  for (const [locale, value] of Object.entries(prefixes)) {
    if (!locales.includes(locale)) throw routingError(pkg, "unknown_locale", at(locale));
    if (typeof value !== "string" || value[0] !== "/" || !SEGMENT.test(value.slice(1)))
      throw routingError(pkg, "prefix_value", at(locale) + " (" + JSON.stringify(value) + ")");
    const lower = value.slice(1).toLowerCase();
    const owner = taken.get(lower);
    const other = seen.get(lower);
    if ((owner !== undefined && owner !== locale) || other !== undefined)
      throw routingError(
        pkg,
        "prefix_taken",
        at(locale) + " (" + JSON.stringify(value) + ")",
        " (" + JSON.stringify(other ?? owner) + ")",
      );
    seen.set(lower, locale);
  }
}

/**
 * Routing contract 5.4: `domains` in a static build (Next's `output: "export"`, `nuxt generate`)
 * is a build error, `domain_static`: static files answer without a request, so no host chooses
 * a domain. The adapter calls it when its build is static; `command` names the framework's
 * setting or command. Undefined or `[]`: no domains, nothing to say.
 */
export function checkStaticBuild(
  domains: unknown,
  pkg: string,
  prefix: string,
  command: string,
): void {
  if (Array.isArray(domains) && domains.length)
    throw routingError(pkg, "domain_static", "`" + prefix + "domains`", " (" + command + ")");
}
