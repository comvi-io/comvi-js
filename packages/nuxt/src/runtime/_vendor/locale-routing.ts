// GENERATED from packages/locale-routing/src/index.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/**
 * locale-routing — framework-neutral locale routing primitives.
 *
 * Private to this repository: this source is inlined into @comvi/next at build time and
 * vendored into @comvi/nuxt's runtime. Nothing published names it, which is why
 * the doc comments below do not spell the workspace package name either.
 *
 * Zero dependencies, pure functions, no `node:`/`url` imports — framework
 * couplings (e.g. Next's `UrlObject`) stay in framework-side adapters.
 *
 * Semantics:
 * - Locale matching is SEGMENT-based: `/ensemble` never matches `en`.
 * - The prefix parse keeps a trailing slash (`/de/` → `/`, `/de/about/` → `/about/`) and
 *   normalizes to a leading slash; `finishUrl` then applies `trailingSlash` and the one path
 *   normalization (`cleanPath`).
 * - `Accept-Language` has ONE matcher, {@link resolveAcceptLanguage}, shared by
 *   every integration; its rules are written out at the function.
 */

import { routingError } from "./validate";
import { ALTERNATE_LINKS_HINT } from "./plugins";
import {
  impliesDefault,
  localeOf,
  PREFIX_MODES,
  type LocalePrefixes,
  type LocalePrefixMode,
} from "./url";
import type { PathnamesMap } from "./pathnames";

export * from "./pathnames";
export * from "./validate";
export * from "./url";
export * from "./alternates";
export * from "./host";
export * from "./plugins";
export * from "./domains";
export * from "./alternate-links";
export * from "./plugin-checks";

/**
 * Match an `Accept-Language` header against the configured locales.
 *
 * THE one implementation. Every integration resolves the header through this
 * function — next imports it, nuxt vendors it — because two copies of these
 * twenty lines is what let `q=0` be honoured in one framework and ignored in
 * the other for a whole release. `tooling/test-utils/acceptLanguageTable.ts`
 * holds the input table that all of them assert; the rules it pins are:
 *
 * 1. **Parsing.** Entries split on `,` and are trimmed. The language tag is
 *    everything before the first `;`. Only the FIRST parameter after the tag is
 *    examined for a quality value, and its text is read with `parseFloat`;
 *    anything absent or unparseable (`;q=`, a bare `;q`, `;q=abc`, or no
 *    parameter at all) means q = 1, the most preferred. The parameter's NAME is
 *    not checked, so `;level=1` is read as the q value and `;Q=0.5` works.
 * 2. **Refusals are dropped, not ranked last.** `q=0` means "not acceptable"
 *    (RFC 9110, section 12.4.2), so a refused entry is removed before matching; sorting
 *    alone still let `fr;q=0` win when it was the only entry matching a
 *    configured locale. Negative q is refused the same way. An entry with an
 *    empty tag (a stray comma) can match nothing and goes too.
 * 3. **Order.** Remaining entries are sorted by descending q with a stable
 *    sort, so ties keep the order the client wrote them in.
 * 4. **Matching.** Each tag in that order is tried against `locales` IN
 *    CONFIGURATION ORDER, three ways, and the first hit wins outright:
 *    an exact case-insensitive match; then the tag's base language against a
 *    whole locale (`en-US` → `en`); then a configured locale under that base
 *    language (`en` → `en-US`). A later, better-matching entry never overrides
 *    an earlier entry's weaker match.
 * 5. **No weighing beyond that.** Script and region subtags are not scored:
 *    with `["zh-Hant-TW", "zh-Hans"]`, `zh-Hans-CN` resolves to `zh-Hant-TW`
 *    because that is the first locale under base `zh`.
 * 6. **`*` is not expanded.** It names no configured locale, so it matches
 *    nothing and the next entry is tried.
 * 7. **The CONFIGURED spelling comes back**, never the header's: `pt-br`
 *    against `["pt-BR"]` returns `pt-BR`. `undefined` means no configured
 *    locale is acceptable — each caller decides what to do with that, and the
 *    frameworks differ (next's middleware falls back to `defaultLocale`).
 *
 * Known limitation, shared by every caller by construction: because only the
 * first parameter is read (as the weight), a header that puts another parameter before
 * `q` — `en;level=1;q=0.5` — is treated as q = 1. Real browsers do not send
 * that shape. It is one implementation's limitation now rather than two.
 *
 * @example
 * resolveAcceptLanguage('en-US,fr;q=0.5', ['en', 'fr']) // 'en'
 * resolveAcceptLanguage('fr;q=0', ['en', 'fr'])         // undefined
 */
export function resolveAcceptLanguage(
  acceptLanguage: string,
  locales: readonly string[],
): string | undefined {
  const entries = acceptLanguage
    .split(",")
    .map((entry) => {
      const [tag, firstParam] = entry.trim().split(";");
      // `String()` is what carries an absent parameter into the `isNaN`
      // backstop below, so that backstop is the single source of the
      // "most preferred" default rather than one of two fallbacks.
      const quality = parseFloat(String(firstParam?.split("=")[1]));
      return { tag: tag.trim(), quality: isNaN(quality) ? 1 : quality };
    })
    .filter(({ tag, quality }) => tag.length > 0 && quality > 0)
    .sort((a, b) => b.quality - a.quality);

  for (const { tag } of entries) {
    const normalizedTag = tag.toLowerCase();

    const exactMatch = locales.find((locale) => locale.toLowerCase() === normalizedTag);
    if (exactMatch) return exactMatch;

    const baseLang = normalizedTag.split("-")[0];
    const baseMatch = locales.find((locale) => locale.toLowerCase() === baseLang);
    if (baseMatch) return baseMatch;

    const prefixMatch = locales.find((locale) => locale.toLowerCase().startsWith(baseLang + "-"));
    if (prefixMatch) return prefixMatch;
  }

  return undefined;
}

/**
 * Extract the locale code from the first segment of a URL path.
 *
 * @example
 * extractLocaleFromPath('/de/about', ['en', 'de']) // 'de'
 * extractLocaleFromPath('/about', ['en', 'de'])    // undefined
 * extractLocaleFromPath('/ensemble', ['en', 'de']) // undefined
 */
export function extractLocaleFromPath(
  pathname: string,
  locales: readonly string[],
  prefixes?: LocalePrefixes,
): string | undefined {
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  return firstSegment === undefined ? undefined : localeOf(firstSegment, locales, prefixes);
}

/**
 * Strip the locale prefix from a path.
 *
 * Segment-based matching (`/ensemble` is never affected by locale `en`) with
 * trailing-slash preservation (`/de/about/` → `/about/`, `/de/` → `/`).
 * Only the first segment is ever removed; the remainder of the path is
 * returned byte-for-byte.
 *
 * @example
 * stripLocalePrefix('/de/about', ['en', 'de'])  // '/about'
 * stripLocalePrefix('/de', ['en', 'de'])        // '/'
 * stripLocalePrefix('/de/about/', ['en', 'de']) // '/about/'
 * stripLocalePrefix('/ensemble', ['en', 'de'])  // '/ensemble'
 */
export function stripLocalePrefix(
  pathname: string,
  locales: readonly string[],
  prefixes?: LocalePrefixes,
): string {
  return splitLocalePrefix(pathname, locales, prefixes).rest;
}

/**
 * THE prefix parse (the seam the URL generator and Nuxt's route generation share):
 * the locale a path's first segment names and the path without it. The rules of
 * {@link stripLocalePrefix}: segment-based, at the very start only, trailing slash kept,
 * `rest` normalized to a leading slash.
 */
export function splitLocalePrefix(
  pathname: string,
  locales: readonly string[],
  prefixes?: LocalePrefixes,
): { locale?: string; rest: string } {
  const normalized = pathname === "" || pathname.startsWith("/") ? pathname || "/" : `/${pathname}`;
  const first = normalized.split("/").filter(Boolean)[0];
  const locale = first === undefined ? undefined : localeOf(first, locales, prefixes);
  // Segment match must sit at the very start of the path ("/de" or "/de/…");
  // anything else (e.g. "//de/about") is left untouched.
  if (!locale || (normalized !== `/${first}` && !normalized.startsWith(`/${first}/`))) {
    return { rest: normalized };
  }
  return { locale, rest: normalized.slice(first!.length + 1) || "/" };
}

/**
 * `defineRouting` (seen by the client too): the keys of the routing rules, `use` included
 * (the plugins are a key of the ROUTING object, so every URL producer reads
 * them).
 */
export const DEFINE_ROUTING_KEYS = [
  "locales",
  "defaultLocale",
  "localePrefix",
  "localeCookie",
  "pathnames",
  "domains",
  "localePrefixes",
  "trailingSlash",
  "use",
] as const;
/** `createMiddleware` (server only): the same plus the server's own (written out, not spread: a spread keeps the list in a bundle that does not use it). */
export const MIDDLEWARE_KEYS = [
  "locales",
  "defaultLocale",
  "localePrefix",
  "localeCookie",
  "pathnames",
  "domains",
  "localePrefixes",
  "trailingSlash",
  "detectLocale",
  "localeDetection",
  "redirectStatusCode",
  "trustForwardedHost",
  "use",
] as const;
/**
 * The routing keys of the Nuxt module: the same names but the functions (`use`,
 * `detectLocale`: a function does not serialize in `nuxt.config`), plus the
 * module key `alternateLinks`.
 */
export const NUXT_ROUTING_KEYS = [
  "locales",
  "defaultLocale",
  "localePrefix",
  "localeCookie",
  "pathnames",
  "domains",
  "localePrefixes",
  "trailingSlash",
  "localeDetection",
  "redirectStatusCode",
  "trustForwardedHost",
  "alternateLinks",
] as const;
/** RFC 9110 `token`: a cookie or header name, so nothing a `Set-Cookie` reads as an attribute. */
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const oneOf =
  (...values: readonly unknown[]) =>
  (v: unknown) =>
    values.includes(v);
const isFunction = (v: unknown) => typeof v === "function";
const isToken = (v: unknown) => typeof v === "string" && TOKEN.test(v);
/** A locale entry: a code; in Nuxt's module also an object with a `code` (its locale objects). */
const isCode = (l: unknown) => typeof l === "string" || (isObject(l) && typeof l.code === "string");

/**
 * The routing object of an adapter that takes the app's own object (`@comvi/next`'s
 * `defineRouting` and `createMiddleware`): `locales` a non-empty list of code STRINGS and a
 * `defaultLocale` (without them `createMiddleware({})` would rewrite `/` to `/undefined`, and a
 * locale object would throw a `TypeError` per request). Nuxt's module takes locale objects and checks
 * its required keys itself.
 */
export function checkRequiredRouting(input: object, pkg: string): void {
  // `null` (or any non-object) has neither key: the same coded errors, never a TypeError
  const record = (input ?? {}) as Record<string, unknown>;
  const locales = record.locales;
  // `Array.from`: a hole (`["en", , "fr"]`) is `undefined`, which `.every()` alone would skip
  if (
    !Array.isArray(locales) ||
    !locales.length ||
    !Array.from(locales).every((l) => typeof l === "string")
  )
    throw routingError(pkg, "invalid_type", "`locales`", " a non-empty list of locale codes");
  if (record.defaultLocale === undefined)
    throw routingError(pkg, "invalid_type", "`defaultLocale`", " a locale code");
}

/**
 * THE option schema: each key's type and value domain, and the text of what
 * it takes. A nested key is `group.key`; a key absent from the input is not checked (a
 * required one is, in {@link checkRoutingOptions}). The `invalid_value` check walks this table.
 * The `oneOf` calls are pure: a client bundle that never checks options drops the table (O6).
 */
const OPTION_SCHEMA: Readonly<
  Record<string, readonly [(v: unknown) => boolean, string, ("invalid_type" | "invalid_value")?]>
> = {
  defaultLocale: [(v) => typeof v === "string" && v !== "", " a locale code"],
  localeCookie: [
    (v) => v === false || isToken(v) || isObject(v),
    " false, a cookie name or an object",
  ],
  "localeCookie.name": [isToken, " a cookie name (letters, digits and !#$%&'*+.^_`|~-)"],
  "localeCookie.maxAge": [
    (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
    " a number of seconds, 0 or more",
  ],
  "localeCookie.secure": [/* @__PURE__ */ oneOf(true, false), " true, false", "invalid_value"],
  "localeCookie.sameSite": [
    /* @__PURE__ */ oneOf("lax", "strict", "none"),
    ' "lax", "strict", "none"',
    "invalid_value",
  ],
  "localeCookie.domain": [
    (v) => typeof v === "string" && /^\.?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*$/.test(v),
    " a host name",
  ],
  localeDetection: [(v) => v === false || isObject(v), " false or an object"],
  pathnames: [isObject, " an object of pages"],
  use: [Array.isArray, " a list of the imported plugins"],
  "localeDetection.order": [Array.isArray, " a list of sources"],
  "localeDetection.redirectOn": [
    /* @__PURE__ */ oneOf("root", "all"),
    ' "root", "all"',
    "invalid_value",
  ],
  "localeDetection.queryParam": [
    (v) => typeof v === "string" && /^[A-Za-z0-9_.~-]+$/.test(v),
    " a query parameter name (letters, digits and _.~-)",
  ],
  "localeDetection.headerName": [isToken, " a header name"],
  "localeDetection.resolveAcceptLanguage": [isFunction, " a function"],
  detectLocale: [isFunction, " a function"],
  trailingSlash: [/* @__PURE__ */ oneOf(true, false), " true, false", "invalid_value"],
  trustForwardedHost: [/* @__PURE__ */ oneOf(true, false), " true, false", "invalid_value"],
};

/** A key one adapter has under another shape, and what to write there instead. */
const TOP_REPLACED: Record<string, string> = { alternateLinks: ALTERNATE_LINKS_HINT };

/**
 * Reject what the routing does not have: a top-level key outside `allowed`, a value outside
 * its type or domain (the option schema), a `localePrefix` outside the four modes, and an
 * unknown key inside `localeCookie` / `localeDetection`.
 * `prefix` is how the app wrote the options' place (`"comvi."` in Nuxt).
 */
export function checkRoutingOptions(
  input: object,
  allowed: readonly string[],
  pkg: string,
  prefix = "",
): void {
  const record = input as Record<string, unknown>;
  for (const key in record) {
    const where = "`" + prefix + key + "`";
    if (!allowed.includes(key)) {
      const use = Object.prototype.hasOwnProperty.call(TOP_REPLACED, key)
        ? TOP_REPLACED[key]
        : undefined;
      throw routingError(pkg, "unknown_key", where, use ? ": " + use : "");
    }
  }
  // Every key's type and value domain, from the one schema.
  const locales0 = record.locales;
  if (
    locales0 !== undefined &&
    !(Array.isArray(locales0) && locales0.length > 0 && Array.from(locales0).every(isCode))
  )
    throw routingError(
      pkg,
      "invalid_type",
      "`" + prefix + "locales`",
      " a non-empty list of locale codes",
    );
  for (const key in OPTION_SCHEMA) {
    const dot = key.indexOf(".");
    const group = dot < 0 ? record : record[key.slice(0, dot)];
    const value = isObject(group) ? group[dot < 0 ? key : key.slice(dot + 1)] : undefined;
    if (value !== undefined && !OPTION_SCHEMA[key]![0](value))
      throw routingError(
        pkg,
        OPTION_SCHEMA[key]![2] || "invalid_type",
        "`" + prefix + key + "`",
        OPTION_SCHEMA[key]![1],
      );
  }
  // A browser drops a `SameSite=None` cookie without `Secure`: the locale choice would be lost.
  const cookie = record.localeCookie;
  if (isObject(cookie) && cookie.sameSite === "none" && cookie.secure === false)
    throw routingError(
      pkg,
      "invalid_value",
      "`" + prefix + "localeCookie.secure`",
      ' true when `sameSite` is "none" (a browser drops such a cookie without `Secure`)',
    );
  // `X-Forwarded-Host` picks a configured domain: without domains it would do nothing.
  if (
    record.trustForwardedHost === true &&
    !(Array.isArray(record.domains) && record.domains.length)
  )
    throw routingError(pkg, "trust_without_domains", "`" + prefix + "trustForwardedHost`");
  // One of the five redirect statuses.
  const status = record.redirectStatusCode;
  if (status !== undefined && !REDIRECT_STATUSES.includes(status as RedirectStatus))
    throw routingError(
      pkg,
      "invalid_value",
      "`" + prefix + "redirectStatusCode`",
      " " + REDIRECT_STATUSES.join(", "),
    );
  // A list (its entries are the `domains` plugin's check, `validateDomains`).
  if (record.domains !== undefined && !Array.isArray(record.domains))
    throw routingError(
      pkg,
      "invalid_type",
      "`" + prefix + "domains`",
      " a list of `{ domain, defaultLocale, locales }`",
    );
  const locales = record.locales;
  const codes = Array.isArray(locales)
    ? locales.map((l) => (typeof l === "string" ? l : (l as { code?: string } | null)?.code))
    : [];
  // A locale code is one URL segment as written (`fr+CA` arrives as
  // `fr%2BCA` and never matches its prefix again), and no two differ only in case (the
  // prefix is read case-insensitively, item 5).
  const seen = new Map<string, string>();
  for (const code of codes) {
    if (typeof code !== "string") continue;
    const where = "`" + prefix + "locales` (" + JSON.stringify(code) + ")";
    if (!/^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/.test(code))
      throw routingError(pkg, "locale_chars", where);
    const other = seen.get(code.toLowerCase());
    if (other !== undefined && other !== code)
      throw routingError(pkg, "locale_case", where, " (" + JSON.stringify(other) + ")");
    seen.set(code.toLowerCase(), code);
  }
  const defaultLocale = record.defaultLocale;
  if (codes.length > 0 && !codes.includes(defaultLocale as string)) {
    const where = "`" + prefix + "defaultLocale` (" + JSON.stringify(defaultLocale) + ")";
    throw routingError(pkg, "default_locale", where);
  }
  const mode = record.localePrefix;
  if (mode !== undefined && !PREFIX_MODES.includes(mode as string)) {
    const where = "`" + prefix + "localePrefix`";
    // the snake_case spelling of the fourth mode
    const kebab = String(mode).replace(/_/g, "-");
    const near = PREFIX_MODES.includes(kebab) ? ' (did you mean "' + kebab + '"?)' : "";
    throw routingError(
      pkg,
      "invalid_value",
      where,
      " " + PREFIX_MODES.map((m) => '"' + m + '"').join(", ") + near,
    );
  }
  for (const { key, use } of findUnknownRoutingOptionKeys(record)) {
    const hint = use ? ": use `" + prefix + use + "`" : "";
    throw routingError(pkg, "unknown_key", "`" + prefix + key + "`", hint);
  }
}

// ---------------------------------------------------------------------------
// The routing options both framework integrations take — ONE schema.
//
// Names, shapes and defaults live here and nowhere else: next normalizes its
// `defineRouting` / `createMiddleware` options through `normalizeRoutingOptions`,
// nuxt normalizes its module options through the same function at build time.
// Nothing in it differs between the frameworks, the cookie name included. See
// `docs/design/next-nuxt-parity.md`.
// ---------------------------------------------------------------------------

/**
 * A detection source. The URL path is always consulted first and is not one of
 * these. `query` reads `queryParam`, `header` reads `headerName`; each is inert
 * until its name is set.
 */
export type LocaleDetectionSource = "query" | "cookie" | "header" | "accept-language";

/** Custom `Accept-Language` resolution: return a configured locale, or `undefined`. */
export type ResolveAcceptLanguage = (
  acceptLanguage: string,
  locales: readonly string[],
  defaultLocale: string,
) => string | undefined;

/** The locale cookie's attributes. */
export interface LocaleCookieOptions {
  /** Default: the framework's own name. */
  name?: string;
  /** Lifetime in seconds. Default: one year. */
  maxAge?: number;
  /** The Secure flag. Default: `true`; always off in development. */
  secure?: boolean;
  /** Default: `"lax"`. */
  sameSite?: "lax" | "strict" | "none";
  /** Send the cookie to this domain and its subdomains. Unset: the host only. */
  domain?: string;
}

/**
 * Where the locale preference is persisted: `false` writes and reads no cookie,
 * a string is the cookie name, an object sets its attributes.
 */
export type LocaleCookieConfig = false | string | LocaleCookieOptions;

/** Where detection acts under `as-needed`. */
export type RedirectOn = "root" | "all";

export interface LocaleDetectionConfig {
  /** Default: `["query", "cookie", "accept-language"]`. The URL path always comes first. */
  order?: LocaleDetectionSource[];
  /**
   * Under `localePrefix: "as-needed"` and `"prefix-and-default"`: `"root"` detects (cookie, headers) on `/` only, and
   * any other path without a prefix is the default locale's URL and shows it; `"all"`
   * detects on every path without a prefix. A `query` source in `order` acts on every
   * path either way. Accepted and without effect under `always` and `never`.
   * Default: `"root"`.
   */
  redirectOn?: RedirectOn;
  /** Query parameter to read an explicit locale from. Unset: not read. */
  queryParam?: string;
  /** Request header read when `"header"` is in `order`. */
  headerName?: string;
  /** Replaces the built-in `Accept-Language` matcher. */
  resolveAcceptLanguage?: ResolveAcceptLanguage;
}

/** The shared routing options, as an app writes them. */
export interface RoutingOptions {
  locales: readonly string[];
  defaultLocale: string;
  localePrefix?: LocalePrefixMode;
  localeCookie?: LocaleCookieConfig;
  localeDetection?: false | LocaleDetectionConfig;
  /** A different URL path per locale, written in readable text. */
  pathnames?: PathnamesMap;
  /**
   * A custom URL prefix per locale: `{ "en-GB": "/uk" }`. One segment;
   * only the URL changes, the cookie, the `[locale]` segment, hreflang and route names keep the
   * code. Accepted and without effect under `localePrefix: "never"`.
   */
  localePrefixes?: LocalePrefixes;
}

export type ResolvedLocaleCookie = Required<Omit<LocaleCookieOptions, "domain">> &
  Pick<LocaleCookieOptions, "domain">;

export interface ResolvedLocaleDetection {
  order: LocaleDetectionSource[];
  redirectOn: RedirectOn;
  queryParam?: string;
  headerName?: string;
  resolveAcceptLanguage?: ResolveAcceptLanguage;
}

/** {@link RoutingOptions} with every default applied and nothing unset left as `undefined`. */
export interface NormalizedRoutingOptions {
  locales: string[];
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  localeCookie: ResolvedLocaleCookie | false;
  localeDetection: ResolvedLocaleDetection | false;
  pathnames: PathnamesMap;
  /** Present only where it acts (a non-empty map, a mode with prefixes) */
  localePrefixes?: LocalePrefixes;
}

/** The default mode (its literal type: an adapter's own narrower mode type accepts it). */
export const DEFAULT_LOCALE_PREFIX = "as-needed" satisfies LocalePrefixMode;
/** `query` is inert until `queryParam` is set, so this reads the cookie, then Accept-Language. */
export const DEFAULT_DETECTION_ORDER: readonly LocaleDetectionSource[] = [
  "query",
  "cookie",
  "accept-language",
];
/** One year, in seconds. */
export const DEFAULT_COOKIE_MAX_AGE = 31_536_000;
/**
 * The locale cookie's name in both frameworks: the name `detect()` and `persist()` of the
 * core read and write (its `LOCALE_KEY`), so one cookie serves the router and the plugins.
 * A copy, not an import: the Edge middleware graph stays core-free. The next and nuxt
 * tests pin the two equal.
 */
export const DEFAULT_LOCALE_COOKIE = "comvi_locale";

/**
 * Drop `undefined` values: nuxt's runtime config turns one into `""`, and a
 * normalized shape should say "unset" one way only.
 */
function definedOnly<T extends object>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as T;
}

/** `localeCookie` with its defaults applied, or `false` for no cookie at all. */
export function normalizeLocaleCookie(
  cookie: LocaleCookieConfig | undefined,
): ResolvedLocaleCookie | false {
  if (cookie === false) return false;
  const { name, maxAge, secure, sameSite, domain }: LocaleCookieOptions =
    typeof cookie === "string" ? { name: cookie } : cookie || {};
  // An unset `domain` stays absent rather than `undefined`.
  const resolved: ResolvedLocaleCookie = {
    name: name ?? DEFAULT_LOCALE_COOKIE,
    maxAge: maxAge ?? DEFAULT_COOKIE_MAX_AGE,
    secure: secure ?? true,
    sameSite: sameSite ?? "lax",
  };
  if (domain !== undefined) resolved.domain = domain;
  return resolved;
}

/**
 * The `document.cookie` assignment that records `locale` as the user's choice:
 * the same name, path, lifetime and attributes the middleware writes, so the
 * browser replaces that cookie instead of keeping a second one beside it.
 *
 * For the one moment only the browser knows about — an explicit locale switch.
 * A URL that names no locale (`as-needed`'s default locale, every URL under
 * `never`) is resolved from this cookie, so the switch has to update it BEFORE
 * it navigates; the middleware's own write arrives with the response, which is
 * one request too late. `secure` is the caller's: a browser drops a `Secure`
 * cookie set from a plain-HTTP page.
 */
export function serializeLocaleCookie(
  cookie: ResolvedLocaleCookie,
  locale: string,
  secure: boolean,
): string {
  const { name, maxAge, sameSite, domain } = cookie;
  return (
    `${name}=${encodeURIComponent(locale)}; Path=/; Max-Age=${maxAge}` +
    `; SameSite=${sameSite[0]!.toUpperCase()}${sameSite.slice(1)}` +
    (domain === undefined ? "" : `; Domain=${domain}`) +
    (secure ? "; Secure" : "")
  );
}

/** `localeDetection` with its defaults applied, or `false` for detection off. */
export function normalizeLocaleDetection(
  detection: false | LocaleDetectionConfig | undefined,
): ResolvedLocaleDetection | false {
  if (detection === false) return false;
  return definedOnly({
    order: [...(detection?.order ?? DEFAULT_DETECTION_ORDER)],
    redirectOn: detection?.redirectOn ?? "root",
    queryParam: detection?.queryParam,
    headerName: detection?.headerName,
    resolveAcceptLanguage: detection?.resolveAcceptLanguage,
  });
}

/**
 * The shared routing options with every default applied — the one place a
 * name or a default is decided, the same for both frameworks. Built from the
 * two per-option normalizers above.
 */
export function normalizeRoutingOptions(input: RoutingOptions): NormalizedRoutingOptions {
  return definedOnly({
    // A locale repeated (layers merge arrays) is one locale; the first one wins.
    locales: [...new Set(input.locales)],
    defaultLocale: input.defaultLocale,
    localePrefix: input.localePrefix ?? DEFAULT_LOCALE_PREFIX,
    localeCookie: normalizeLocaleCookie(input.localeCookie),
    localeDetection: normalizeLocaleDetection(input.localeDetection),
    pathnames: input.pathnames ?? {},
    // Inert under `never` (no URL has a prefix), so it is dropped there
    localePrefixes:
      input.localePrefixes &&
      Object.keys(input.localePrefixes).length &&
      input.localePrefix !== "never"
        ? input.localePrefixes
        : undefined,
  });
}

const COOKIE_KEYS = ["name", "maxAge", "secure", "sameSite", "domain"];
const DETECTION_KEYS = ["order", "redirectOn", "queryParam", "headerName", "resolveAcceptLanguage"];
/** Spellings an older release used, and the key that replaced each. */
const REPLACED_KEYS: Record<string, string> = {
  "localeDetection.cookieName": "localeCookie.name",
  "localeDetection.cookieSecure": "localeCookie.secure",
  "localeCookie.cookieName": "localeCookie.name",
  "localeCookie.cookieMaxAge": "localeCookie.maxAge",
  "localeCookie.cookieSecure": "localeCookie.secure",
};

/**
 * Every key inside `localeCookie` / `localeDetection` (and every `order` entry)
 * the schema does not have, each with the key to use instead where one exists.
 * For integrations that read options from JavaScript the type checker never
 * saw — nuxt's `nuxt.config` and runtime config.
 */
export function findUnknownRoutingOptionKeys(
  input: Pick<RoutingOptions, "localeCookie" | "localeDetection">,
): Array<{ key: string; use?: string }> {
  const unknown: Array<{ key: string; use?: string }> = [];
  const check = (group: string, value: unknown, known: string[]) => {
    if (typeof value !== "object" || value === null) return;
    for (const key of Object.keys(value)) {
      if (!known.includes(key)) {
        unknown.push({ key: `${group}.${key}`, use: REPLACED_KEYS[`${group}.${key}`] });
      }
    }
  };
  check("localeCookie", input.localeCookie, COOKIE_KEYS);
  check("localeDetection", input.localeDetection, DETECTION_KEYS);
  const order = input.localeDetection ? input.localeDetection.order : undefined;
  for (const source of order ?? []) {
    if (!DEFAULT_DETECTION_ORDER.includes(source) && source !== "header") {
      unknown.push({ key: `localeDetection.order: "${String(source)}"` });
    }
  }
  return unknown;
}

/**
 * A configured locale a detection source names, or `undefined` (the caller validates).
 * `candidates`, when given, are the locales a reselection may still choose (the ones that
 * pass `ok`): a source with several candidates (`Accept-Language`) is matched against them, so
 * one switched-off locale skips that locale, not the whole source. Absent: every locale.
 */
export type ReadSource = (
  source: LocaleDetectionSource,
  candidates?: readonly string[],
) => string | undefined;

/**
 * How a locale was chosen. `path`: the URL's prefix. `custom`: the app's own detector
 * (Next's `detectLocale`). `detected`: a source of `localeDetection.order`, or under
 * `never` the slug of one locale. `implied`: an
 * unprefixed non-root path under `as-needed` with `redirectOn: "root"` (any unprefixed path in a
 * history traversal) IS the default locale's URL (such a response writes no cookie). `default`: nothing answered.
 */
export type LocaleVia = "path" | "custom" | "detected" | "implied" | "default";

/** The locale a request is in, and how it was chosen. */
export interface SelectedLocale {
  locale: string;
  via: LocaleVia;
}

/** What a second, narrower selection may add. */
export interface SelectOptions {
  /** A candidate that fails is skipped (the page is disabled in it). The prefix and the
   * default are not checked: the caller decides what a failing default means. */
  ok?: (locale: string) => boolean;
  /**
   * The locales a host serves, its default and its mode (a domain's own `localePrefix`), in
   * place of the configured ones.
   */
  scope?: { defaultLocale: string; locales: readonly string[]; localePrefix?: LocalePrefixMode };
  /**
   * A history traversal (Back, Forward) to `pathname`: where the default locale has no prefix,
   * an unprefixed URL stays in the history only while it shows the default locale (any other
   * locale is redirected away before the entry commits), so it is the default locale's own URL
   * (`implied`), `/` and every path under `redirectOn: "all"` included, whatever the sources
   * (a query parameter included) say now.
   */
  traversal?: boolean;
}

/**
 * The shared part of the routing rules, the same in both adapters (the app's own detector,
 * Next's `detectLocale`, runs before it and is the caller's), in this order:
 *
 * - a locale prefix in `pathname`;
 * - the sources of `localeDetection.order`, read in one pass in the written order, a
 *    source that names nothing skipped; under `never` the `slug` locale stands just
 *    before `accept-language` and acts even with detection off;
 * - under `as-needed` (and `prefix-and-default`) with `redirectOn: "root"`, on an
 *    unprefixed path other than `/`,
 *    only `query` is read, wherever it stands in `order`; when it names nothing, the
 *    default locale (`implied`); with `options.traversal` any unprefixed path is, and
 *    nothing is read;
 * - `defaultLocale`.
 *
 * With `options.scope` (domains) the host's locales, default and mode (a domain's own
 * `localePrefix`) stand in place of the configured ones.
 *
 * `pathname` is `undefined` for a request that is not a page (no prefix, no implied default).
 * An answer outside `locales` (a custom `Accept-Language` matcher's) falls back to
 * `defaultLocale`.
 */
export function selectLocale(
  config: Pick<
    NormalizedRoutingOptions,
    "locales" | "defaultLocale" | "localePrefix" | "localeDetection"
  > & { localePrefixes?: LocalePrefixes },
  pathname: string | undefined,
  read: ReadSource,
  slug?: string,
  options?: SelectOptions,
): SelectedLocale {
  const { localeDetection } = config;
  const {
    locales,
    defaultLocale,
    localePrefix = config.localePrefix,
  } = (options && options.scope) || config;
  const ok = options && options.ok;
  const prefixed =
    pathname === undefined
      ? undefined
      : extractLocaleFromPath(pathname, config.locales, config.localePrefixes);
  if (prefixed) return { locale: prefixed, via: "path" };
  const traversal = !!(options && options.traversal);
  const implied =
    impliesDefault(localePrefix) &&
    pathname !== undefined &&
    (traversal ||
      (pathname !== "/" &&
        pathname !== "" &&
        (!localeDetection || localeDetection.redirectOn !== "all")));
  let found: string | undefined;
  // With a host's scope (domains), an answer the host does not serve is no answer (the next source
  // is read), as a reader matched against the candidates would say
  const scoped = !!(options && options.scope);
  const accept = (candidate: string | undefined) =>
    candidate && (!ok || ok(candidate)) && (!scoped || locales.includes(candidate))
      ? candidate
      : undefined;
  // With `ok`, a source is read against the locales that pass it (an `Accept-Language` of
  // `en,de;q=0.5` with `en` switched off answers `de`, not nothing).
  // A host's scope is the candidates too (`Accept-Language: fr,de` on a domain serving
  // `de` only answers `de`, not the default)
  const candidates = ok ? locales.filter(ok) : options && options.scope ? locales : undefined;
  for (const source of localeDetection ? localeDetection.order : []) {
    // In a traversal the entry showed the default locale: not even the query names another.
    if (implied && (traversal || source !== "query")) continue;
    // The slug is its own candidate just before `accept-language`: when it fails `ok`,
    // the header is still read.
    found =
      (source === "accept-language" && accept(slug)) ||
      accept(candidates ? read(source, candidates) : read(source));
    if (found) break;
  }
  if (!found) found = accept(slug);
  if (found && locales.includes(found)) return { locale: found, via: "detected" };
  return { locale: defaultLocale, via: implied && !found ? "implied" : "default" };
}

/**
 * The first of the routing rules, the app's own detector (Next's `detectLocale`), the same rule
 * with and without domains: `undefined` when it answered nothing (the shared steps
 * follow); an answer the host serves (`scope`'s locales, else every configured one) is the
 * locale; any other answer, an invalid one or a valid one the host does not serve, is the HOST's
 * default (`scope`'s, else `defaultLocale`): never a redirect to another domain.
 */
export function customLocale(
  answer: string | undefined,
  locales: readonly string[],
  defaultLocale: string,
  scope?: { defaultLocale: string; locales: readonly string[] },
): SelectedLocale | undefined {
  if (!answer) return undefined;
  const served = scope ? scope.locales : locales;
  return {
    locale: served.includes(answer) ? answer : scope ? scope.defaultLocale : defaultLocale,
    via: "custom",
  };
}

/** A redirect status `redirectStatusCode` accepts. */
export type RedirectStatus = 301 | 302 | 303 | 307 | 308;
/** The statuses `redirectStatusCode` accepts; anything else is `invalid_value`. */
export const REDIRECT_STATUSES: readonly RedirectStatus[] = [301, 302, 303, 307, 308];

/**
 * THE status rule of the routing rules, the same in both adapters, decided AFTER the cookie
 * decision: the configured status applies only when the locale came from the path (`path`:
 * its prefix; `implied`: the default an unprefixed path names) and the response writes no
 * cookie; every other redirect is 307. A locale chosen by a cookie, a header, the query, the
 * app's detector or nothing may change on the next visit, and a cached permanent redirect would
 * keep the old answer; a redirect that writes the cookie (a named switch) would lose the write
 * once cached. The adapter says what `writesCookie` covers, by two rules both adapters keep:
 * a redirect that DROPS the request's prefix carries a named switch and counts as writing
 * (307); a redirect whose locale is the path's and that KEEPS the prefix writes no cookie
 * itself (its target, a document with that prefix, writes it), so the configured status
 * reaches every client, one without the cookie too.
 */
export function redirectStatus(
  via: LocaleVia,
  writesCookie: boolean,
  configured: RedirectStatus | undefined,
): RedirectStatus {
  // A value outside the five is 307: production runs no configuration check.
  return REDIRECT_STATUSES.includes(configured!) &&
    (via === "path" || via === "implied") &&
    !writesCookie
    ? configured!
    : 307;
}
