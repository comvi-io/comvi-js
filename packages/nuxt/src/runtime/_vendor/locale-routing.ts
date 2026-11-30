// GENERATED from packages/locale-routing/src/index.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/**
 * locale-routing — framework-neutral locale routing primitives.
 *
 * Workspace-private: this source is inlined into @comvi/next at build time and
 * vendored into @comvi/nuxt's runtime. Nothing published names it, which is why
 * the doc comments below do not spell the workspace package name either.
 *
 * Zero dependencies, pure functions, no `node:`/`url` imports — framework
 * couplings (e.g. Next's `UrlObject`) stay in framework-side adapters.
 *
 * Semantics:
 * - Locale matching is SEGMENT-based: `/ensemble` never matches `en`.
 * - Trailing slashes are PRESERVED: `/de/` → `/`, `/de/about/` → `/about/`.
 * - Inputs are normalized to a leading slash; interior bytes are never rewritten.
 * - `Accept-Language` has ONE matcher, {@link resolveAcceptLanguage}, shared by
 *   every integration; its rules are written out at the function.
 */

/** Locale prefix strategy shared by all Comvi framework integrations. */
export type LocalePrefixMode = "always" | "as-needed" | "never";

/**
 * Locale-specific slug overrides per canonical path,
 * e.g. `{ "/about": { de: "/ueber-uns" } }`.
 */
export type PathnamesMap = Record<string, Record<string, string | false | undefined> | false>;

/** Options for {@link buildLocalizedPath}. */
export interface BuildLocalizedPathOptions {
  /** Default locale code (left unprefixed in `"as-needed"` mode). */
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  /**
   * Optional canonical-path → per-locale slug map. Looked up by the exact
   * `path` argument first; if that misses, by the same path with duplicate
   * slashes collapsed and a single trailing slash split off, so `"/about/"`
   * and `"//about"` still find `"/about"`'s slug. A leading slash is never
   * added for the lookup (`"about"` is not `"/about"`).
   */
  pathnames?: PathnamesMap;
}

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
 *    (RFC 9110 §12.4.2), so a refused entry is removed before matching; sorting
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
 * first parameter is read (rule 1), a header that puts another parameter before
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
): string | undefined {
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0];
  return firstSegment !== undefined && locales.includes(firstSegment) ? firstSegment : undefined;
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
export function stripLocalePrefix(pathname: string, locales: readonly string[]): string {
  const normalized = pathname === "" || pathname.startsWith("/") ? pathname || "/" : `/${pathname}`;
  const segments = normalized.split("/").filter(Boolean);
  const first = segments[0];

  if (first === undefined || !locales.includes(first)) {
    return normalized;
  }

  // Segment match must sit at the very start of the path ("/de" or "/de/…");
  // anything else (e.g. "//de/about") is left untouched.
  if (normalized !== `/${first}` && !normalized.startsWith(`/${first}/`)) {
    return normalized;
  }

  const rest = normalized.slice(first.length + 1);
  return rest === "" ? "/" : rest;
}

/**
 * Split a full path into pathname and query/hash suffix (split at the first
 * `?` or `#`).
 */
export function splitPathAndSuffix(path: string): { pathname: string; suffix: string } {
  const match = path.match(/[?#]/);
  if (!match || match.index === undefined) {
    return { pathname: path, suffix: "" };
  }
  return { pathname: path.slice(0, match.index), suffix: path.slice(match.index) };
}

/**
 * Set one query parameter while preserving unrelated query segments and the
 * hash. Duplicate occurrences of the target parameter are collapsed to one
 * value; malformed unrelated segments are preserved verbatim.
 */
export function setQueryParamInSuffix(suffix: string, key: string, value: string): string {
  const hashIndex = suffix.indexOf("#");
  const hash = hashIndex >= 0 ? suffix.slice(hashIndex) : "";
  const queryWithPrefix = hashIndex >= 0 ? suffix.slice(0, hashIndex) : suffix;
  const rawQuery = queryWithPrefix.startsWith("?") ? queryWithPrefix.slice(1) : "";
  const encodedKey = encodeURIComponent(key);
  const encodedValue = encodeURIComponent(value);
  const segments = rawQuery ? rawQuery.split("&") : [];
  const updatedSegments: string[] = [];
  let replaced = false;

  for (const segment of segments) {
    const separatorIndex = segment.indexOf("=");
    const rawKey = separatorIndex >= 0 ? segment.slice(0, separatorIndex) : segment;
    let decodedKey: string | undefined;

    try {
      decodedKey = decodeURIComponent(rawKey.replace(/\+/g, " "));
    } catch {
      // Preserve malformed unrelated query segments verbatim.
    }

    if (decodedKey === key) {
      if (!replaced) {
        updatedSegments.push(`${encodedKey}=${encodedValue}`);
        replaced = true;
      }
      continue;
    }

    updatedSegments.push(segment);
  }

  if (!replaced) {
    updatedSegments.push(`${encodedKey}=${encodedValue}`);
  }

  return `?${updatedSegments.join("&")}${hash}`;
}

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
const encodeSegment = (segment: string): string => {
  try {
    return encodeURIComponent(decodeURIComponent(segment));
  } catch {
    return segment;
  }
};

/** A path in the one encoded form every `pathnames` comparison uses. */
export const encodePath = (path: string): string => path.split("/").map(encodeSegment).join("/");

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
function lookupPathname(path: string, locale: string, pathnames: PathnamesMap): string | undefined {
  const c = compilePathnames(pathnames);
  const { key, slash } = pathKey(path);
  const page = c.keys.get(key);
  const mapped = page === undefined ? undefined : c.out.get(page)!.get(locale);
  return mapped === undefined ? undefined : mapped + slash;
}

// ---------------------------------------------------------------------------
// Configuration errors: ONE table of codes, the same texts in both frameworks.
// `tests/config-errors.test.ts` walks this table and fails for a code that no
// fixture throws, so a new error cannot land without its test.
// ---------------------------------------------------------------------------

export const ROUTING_ERRORS = {
  unknown_key: "is not an option",
  invalid_value: "must be one of",
  default_locale: "must be one of `locales`",
  later: "is not available yet: it arrives in a later 0.8 release",
  not_absolute: 'must start with "/"',
  trailing_slash: 'must not end with "/"',
  root: 'cannot be "/": the root path is not translated',
  query_or_hash: 'must not contain "?" or "#"',
  encoded: 'must be readable text, not percent-encoded: it contains "%"',
  empty_segment: 'must not contain "//"',
  reserved_char: 'must not contain "(", ")", ":" or "*"',
  page_not_object: "must be an object of locales",
  locale_value: "must be a non-empty string",
  unknown_locale: "names a locale that is not in `locales`",
  locale_segment: "must not start with a locale code",
  duplicate: "is the same path as another page in this locale",
  value_is_key: "is the key of another page",
} as const;

export type RoutingErrorCode = keyof typeof ROUTING_ERRORS;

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
  const text = typeof __DEV__ === "undefined" || __DEV__ ? ROUTING_ERRORS[code] : "(" + code + ")";
  const error = new Error("[" + pkg + "] " + where + " " + text + detail + ".") as Error & {
    code: RoutingErrorCode;
  };
  error.code = code;
  return error;
}

/** `defineRouting` (seen by the client too): the keys of routing contract 2.1. */
export const DEFINE_ROUTING_KEYS = [
  "locales",
  "defaultLocale",
  "localePrefix",
  "localeCookie",
  "pathnames",
  "domains",
  "localePrefixes",
  "trailingSlash",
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
 * module key `alternateLinks` (owner, 30.11.2026: the one named difference).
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
/** Allowed by the contract, implemented by a later 0.8 release: each throws `later` until then. */
export const LATER_KEYS: readonly string[] = [
  "domains",
  "localePrefixes",
  "trailingSlash",
  "redirectStatusCode",
  "trustForwardedHost",
  "use",
  "alternateLinks",
];
const PREFIX_MODES: readonly string[] = ["always", "as-needed", "never"];
/** A key one adapter has under another shape, and what to write there instead. */
const TOP_REPLACED: Record<string, string> = { alternateLinks: "`use: [alternateLinks]`" };

/**
 * Reject what the contract does not have: a top-level key outside `allowed`, an
 * allowed key whose release has not come yet (`later`), a `localePrefix` outside
 * the three modes, and an unknown key inside `localeCookie` / `localeDetection`.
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
      const use = TOP_REPLACED[key];
      throw routingError(pkg, "unknown_key", where, use ? ": use " + use : "");
    }
    // "Explicitly off" is the behaviour of this release, not a later one.
    const value = record[key];
    const off =
      value === undefined ||
      (key === "alternateLinks" && value === false) ||
      (key === "domains" && Array.isArray(value) && value.length === 0);
    if (LATER_KEYS.includes(key) && !off) {
      throw routingError(pkg, "later", where);
    }
  }
  const locales = record.locales;
  const codes = Array.isArray(locales)
    ? locales.map((l) => (typeof l === "string" ? l : (l as { code?: string } | null)?.code))
    : [];
  const defaultLocale = record.defaultLocale;
  if (codes.length > 0 && !codes.includes(defaultLocale as string)) {
    const where = "`" + prefix + "defaultLocale` (" + JSON.stringify(defaultLocale) + ")";
    throw routingError(pkg, "default_locale", where);
  }
  const mode = record.localePrefix;
  if (mode !== undefined && !PREFIX_MODES.includes(mode as string)) {
    const where = "`" + prefix + "localePrefix`";
    throw routingError(pkg, "invalid_value", where, ' "always", "as-needed", "never"');
  }
  // `true` is not a value of these two (the types say so; JavaScript does not).
  for (const key of ["localeCookie", "localeDetection"]) {
    if (record[key] === true) {
      const allowed =
        key === "localeCookie" ? " false, a name or an object" : " false or an object";
      throw routingError(pkg, "invalid_value", "`" + prefix + key + "`", allowed);
    }
  }
  const detection = record.localeDetection as { redirectOn?: unknown } | undefined;
  const redirectOn = detection ? detection.redirectOn : undefined;
  if (redirectOn !== undefined && redirectOn !== "root" && redirectOn !== "all") {
    const where = "`" + prefix + "localeDetection.redirectOn`";
    throw routingError(pkg, "invalid_value", where, ' "root", "all"');
  }
  for (const { key, use } of findUnknownRoutingOptionKeys(record)) {
    const hint = use ? ": use `" + prefix + use + "`" : "";
    throw routingError(pkg, "unknown_key", "`" + prefix + key + "`", hint);
  }
}

/**
 * Check a `pathnames` map against the grammar of routing contract 2.2 and throw
 * the first violation, naming the key and the locale. Brackets and `false` are
 * accepted by the contract but arrive in a later 0.8 release: until then they
 * throw `later`, never read as literal text.
 */
export function validatePathnames(
  pathnames: unknown,
  locales: readonly string[],
  pkg: string,
): void {
  if (pathnames === undefined) return;
  if (typeof pathnames !== "object" || pathnames === null || Array.isArray(pathnames)) {
    throw routingError(pkg, "page_not_object", "`pathnames`");
  }
  const map = pathnames as Record<string, unknown>;
  const checkPath = (path: string, where: string) => {
    if (!path.startsWith("/")) throw routingError(pkg, "not_absolute", where);
    if (path === "/") throw routingError(pkg, "root", where);
    if (path.endsWith("/")) throw routingError(pkg, "trailing_slash", where);
    if (/[?#]/.test(path)) throw routingError(pkg, "query_or_hash", where);
    if (path.includes("%")) throw routingError(pkg, "encoded", where);
    if (path.includes("//")) throw routingError(pkg, "empty_segment", where);
    if (/[[\]]/.test(path)) {
      throw routingError(pkg, "later", where, ": `[param]` segments in `pathnames`");
    }
    if (/[():*]/.test(path)) throw routingError(pkg, "reserved_char", where);
    const first = path.split("/")[1]!;
    if (locales.includes(first)) throw routingError(pkg, "locale_segment", where, ` ("${first}")`);
  };
  // The path each page has in each locale: its value, else its key.
  const seen = new Map<string, string>();
  for (const key in map) {
    const where = `\`pathnames["${key}"]\``;
    checkPath(key, where);
    const byLocale = map[key];
    if (byLocale === false)
      throw routingError(pkg, "later", where, ": `false` (a page outside i18n)");
    if (typeof byLocale !== "object" || byLocale === null || Array.isArray(byLocale)) {
      throw routingError(pkg, "page_not_object", where);
    }
    for (const locale in byLocale as Record<string, unknown>) {
      const at = `\`pathnames["${key}"]["${locale}"]\``;
      if (!locales.includes(locale)) throw routingError(pkg, "unknown_locale", at);
      const value = (byLocale as Record<string, unknown>)[locale];
      if (value === false)
        throw routingError(pkg, "later", at, ": `false` (a locale switched off)");
      if (typeof value !== "string" || value === "") throw routingError(pkg, "locale_value", at);
      checkPath(value, at);
    }
  }
  const keys = new Set(Object.keys(map).map(encodePath));
  for (const key in map) {
    for (const [locale, value] of Object.entries(map[key] as Record<string, string>)) {
      if (encodePath(value) !== encodePath(key) && keys.has(encodePath(value))) {
        throw routingError(
          pkg,
          "value_is_key",
          `\`pathnames["${key}"]["${locale}"]\` ("${value}")`,
        );
      }
    }
  }
  for (const locale of locales) {
    for (const key in map) {
      const value = (map[key] as Record<string, string | undefined>)[locale] ?? key;
      const path = encodePath(value);
      const other = seen.get(`${locale}\n${path}`);
      if (other !== undefined) {
        throw routingError(
          pkg,
          "duplicate",
          `\`pathnames["${key}"]\` in "${locale}" ("${value}")`,
          ` (\`pathnames["${other}"]\`)`,
        );
      }
      seen.set(`${locale}\n${path}`, key);
    }
  }
}

/**
 * Build a localized path: optional pathnames-map slug lookup, leading-slash
 * normalization, then locale prefixing per {@link LocalePrefixMode}.
 *
 * Trailing slashes are preserved on non-root paths; the prefixed root is
 * always `/{locale}` (no trailing slash).
 *
 * @param path - Clean canonical path (without locale prefix)
 */
export function buildLocalizedPath(
  path: string,
  locale: string,
  options: BuildLocalizedPathOptions,
): string {
  const { defaultLocale, localePrefix, pathnames } = options;
  const mapped = (pathnames && lookupPathname(path, locale, pathnames)) ?? path;
  return prefixPath(mapped, locale, defaultLocale, localePrefix);
}

/**
 * {@link buildLocalizedPath} without a `pathnames` map: leading-slash normalization, then
 * the locale prefix the mode asks for. For an adapter without a map, which then ships
 * none of the map's code.
 */
export function prefixPath(
  path: string,
  locale: string,
  defaultLocale: string,
  localePrefix: LocalePrefixMode,
): string {
  const normalizedPath = path === "" || path.startsWith("/") ? path || "/" : `/${path}`;
  const needsPrefix =
    localePrefix === "always" || (localePrefix === "as-needed" && locale !== defaultLocale);
  if (!needsPrefix) return normalizedPath;
  return normalizedPath === "/" ? `/${locale}` : `/${locale}${normalizedPath}`;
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

/** Where detection acts under `as-needed` (routing contract 2.1). */
export type RedirectOn = "root" | "all";

export interface LocaleDetectionConfig {
  /** Default: `["query", "cookie", "accept-language"]`. The URL path always comes first. */
  order?: LocaleDetectionSource[];
  /**
   * Under `localePrefix: "as-needed"`: `"root"` detects (cookie, headers) on `/` only, and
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
  /** A different URL path per locale, written in readable text (routing contract 2.2). */
  pathnames?: PathnamesMap;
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
}

export const DEFAULT_LOCALE_PREFIX: LocalePrefixMode = "as-needed";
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

/** A configured locale a detection source names, or `undefined` (the caller validates). */
export type ReadSource = (source: LocaleDetectionSource) => string | undefined;

/** The locale a request is in, and how it was chosen. */
export interface SelectedLocale {
  locale: string;
  /**
   * Step 4 of routing contract 2.4 decided: an unprefixed non-root path under `as-needed`
   * with `redirectOn: "root"` IS the default locale's URL. Such a response writes no cookie.
   */
  implied: boolean;
}

/**
 * Routing contract 2.4, steps 2–5, the same in both adapters (step 1, Next's own
 * `detectLocale`, is the caller's):
 *
 * 2. a locale prefix in `pathname`;
 * 3. the sources of `localeDetection.order`, read in one pass in the written order, a
 *    source that names nothing skipped; under `never` the `slug` locale stands just
 *    before `accept-language` and acts even with detection off;
 * 4. under `as-needed` with `redirectOn: "root"`, on an unprefixed path other than `/`,
 *    only `query` is read, wherever it stands in `order`; when it names nothing, the
 *    default locale (`implied`);
 * 5. `defaultLocale`.
 *
 * `pathname` is `undefined` for a request that is not a page (no prefix, no step 4).
 * An answer outside `locales` (a custom `Accept-Language` matcher's) falls back to
 * `defaultLocale`.
 */
export function selectLocale(
  config: Pick<
    NormalizedRoutingOptions,
    "locales" | "defaultLocale" | "localePrefix" | "localeDetection"
  >,
  pathname: string | undefined,
  read: ReadSource,
  slug?: string,
): SelectedLocale {
  const { locales, defaultLocale, localePrefix, localeDetection } = config;
  const prefixed = pathname === undefined ? undefined : extractLocaleFromPath(pathname, locales);
  if (prefixed) return { locale: prefixed, implied: false };
  const implied =
    localePrefix === "as-needed" &&
    pathname !== undefined &&
    pathname !== "/" &&
    pathname !== "" &&
    (!localeDetection || localeDetection.redirectOn !== "all");
  let found: string | undefined;
  for (const source of localeDetection ? localeDetection.order : []) {
    if (implied && source !== "query") continue;
    found = source === "accept-language" && slug ? slug : read(source);
    if (found) break;
  }
  if (!found) found = slug;
  if (found) return { locale: locales.includes(found) ? found : defaultLocale, implied: false };
  return { locale: defaultLocale, implied };
}
