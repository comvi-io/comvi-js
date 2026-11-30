/**
 * The routing-policy contract `@comvi/next` and `@comvi/nuxt` share: the same
 * settings and the same request must produce the same answer in both.
 *
 * Every row runs through BOTH middlewares (next's `createMiddleware`, nuxt's
 * global route middleware) and BOTH server helpers (next's `getI18n()` after
 * its middleware, nuxt's `useTranslation(event)`), from thin fixtures:
 * `packages/next/tests/routing-policy-contract.test.ts` and
 * `packages/nuxt/tests/routing-policy-contract.test.ts`. A row cannot be fixed
 * for one adapter while the other fails. See `docs/design/next-nuxt-parity.md`.
 *
 * Settings use the shared vocabulary, `localeCookie` and `localeDetection`,
 * exactly as an app writes them. Both packages default the cookie name to
 * {@link DEFAULT_COOKIE}; a row that relies on the default says so by name.
 *
 * The B6/B8 rows request `/` for a prefixless path; the prefixless non-root
 * path is the subject of {@link DOCUMENT_CASES} (routing contract 2.4, with
 * `localeDetection.redirectOn`), which every adapter runs row by row and counts.
 *
 * Test data, so a workspace-package export like the other two tables: it
 * resolves from inside a Stryker sandbox.
 */

/** The locale cookie's default name in both packages (and in `@comvi/core/plugins`). */
export const DEFAULT_COOKIE = "comvi_locale";

export type DetectionSource = "query" | "cookie" | "header" | "accept-language";

export interface RoutingPolicySettings {
  localeCookie?:
    | false
    | string
    | {
        name?: string;
        maxAge?: number;
        secure?: boolean;
        sameSite?: "lax" | "strict" | "none";
        domain?: string;
      };
  localeDetection?:
    | false
    | {
        order?: DetectionSource[];
        redirectOn?: "root" | "all";
        queryParam?: string;
        headerName?: string;
      };
}

export interface PolicyRequest {
  /** The path the browser asked for, without the query. */
  path: string;
  query?: Record<string, string>;
  /** Request cookies by name. */
  cookies?: Record<string, string>;
  /** Request headers, lower-case names. */
  headers?: Record<string, string>;
}

/** Every row uses the same routing: four locales, `en` the default, `as-needed`. */
export const POLICY_LOCALES = ["en", "de", "fr", "uk"] as const;
export const POLICY_DEFAULT_LOCALE = "en";

// ---------------------------------------------------------------------------
// B6 — detection precedence: path > query > cookie > header > default
// ---------------------------------------------------------------------------

export interface DetectionCase {
  why: string;
  settings: RoutingPolicySettings;
  request: PolicyRequest;
  /** The locale the request renders in. */
  expected: string;
}

const QUERY = { localeDetection: { queryParam: "lang" } } as const;

export const DETECTION_PRECEDENCE_CASES: readonly DetectionCase[] = [
  {
    why: "the path wins over the query, the cookie and Accept-Language",
    settings: QUERY,
    request: {
      path: "/de/about",
      query: { lang: "fr" },
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "fr" },
    },
    expected: "de",
  },
  {
    why: "the query wins over the cookie and Accept-Language",
    settings: QUERY,
    request: {
      path: "/",
      query: { lang: "fr" },
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "de" },
    },
    expected: "fr",
  },
  {
    why: "the cookie wins over Accept-Language",
    settings: {},
    request: {
      path: "/",
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "de" },
    },
    expected: "uk",
  },
  {
    why: "Accept-Language wins over the default",
    settings: {},
    request: { path: "/", headers: { "accept-language": "de" } },
    expected: "de",
  },
  {
    why: "the default locale when no source answers",
    settings: {},
    request: { path: "/" },
    expected: "en",
  },
  {
    why: "a configured header wins where the order puts it first",
    settings: { localeDetection: { order: ["header", "cookie"], headerName: "x-locale" } },
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "de" }, headers: { "x-locale": "uk" } },
    expected: "uk",
  },
  {
    why: "a configured header name matches whatever its case",
    settings: { localeDetection: { order: ["header", "cookie"], headerName: "X-Locale" } },
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "de" }, headers: { "x-locale": "uk" } },
    expected: "uk",
  },
  {
    why: "Accept-Language wins over the cookie where the order puts it first",
    settings: { localeDetection: { order: ["accept-language", "cookie"] } },
    request: {
      path: "/",
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "de" },
    },
    expected: "de",
  },
  {
    why: "the query is not read when the order leaves it out",
    settings: { localeDetection: { order: ["cookie"], queryParam: "lang" } },
    request: { path: "/", query: { lang: "fr" }, cookies: { [DEFAULT_COOKIE]: "uk" } },
    expected: "uk",
  },
  {
    why: "the query is not read without queryParam",
    settings: {},
    request: { path: "/", query: { lang: "fr" } },
    expected: "en",
  },
  {
    why: "a path segment that is not a configured locale is not a locale",
    settings: {},
    request: { path: "/zz/about" },
    expected: "en",
  },
  {
    why: "a query naming an unsupported locale falls through to the cookie",
    settings: QUERY,
    request: { path: "/", query: { lang: "zz" }, cookies: { [DEFAULT_COOKIE]: "uk" } },
    expected: "uk",
  },
  {
    why: "a cookie naming an unsupported locale falls through to Accept-Language",
    settings: {},
    request: {
      path: "/",
      cookies: { [DEFAULT_COOKIE]: "zz" },
      headers: { "accept-language": "de" },
    },
    expected: "de",
  },
  {
    why: "a header naming an unsupported locale falls through to the cookie",
    settings: { localeDetection: { order: ["header", "cookie"], headerName: "x-locale" } },
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "uk" }, headers: { "x-locale": "zz" } },
    expected: "uk",
  },
  {
    why: "Accept-Language naming only unsupported locales leaves the default",
    settings: {},
    request: { path: "/", headers: { "accept-language": "ja, ko;q=0.8" } },
    expected: "en",
  },
  {
    why: "q=0 refuses a locale, and the next one is taken",
    settings: {},
    request: { path: "/", headers: { "accept-language": "de;q=0, fr;q=0.5" } },
    expected: "fr",
  },
  {
    why: "q=0 on the only match leaves the default",
    settings: {},
    request: { path: "/", headers: { "accept-language": "de;q=0" } },
    expected: "en",
  },
  {
    why: "detection off ignores the query, the cookie and Accept-Language",
    settings: { localeDetection: false },
    request: {
      path: "/",
      query: { lang: "fr" },
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "de" },
    },
    expected: "en",
  },
  {
    why: "detection off still takes the locale from the path",
    settings: { localeDetection: false },
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "uk" } },
    expected: "de",
  },
  {
    why: "localeCookie: false reads no cookie",
    settings: { localeCookie: false },
    request: {
      path: "/",
      cookies: { [DEFAULT_COOKIE]: "uk" },
      headers: { "accept-language": "de" },
    },
    expected: "de",
  },
  {
    why: "a renamed cookie is read by its new name only",
    settings: { localeCookie: "LANG" },
    request: { path: "/", cookies: { LANG: "uk", [DEFAULT_COOKIE]: "de" } },
    expected: "uk",
  },
];

// ---------------------------------------------------------------------------
// B8 — cookie control
// ---------------------------------------------------------------------------

export interface WrittenCookie {
  name: string;
  value: string;
  maxAge: number;
  sameSite: "lax" | "strict" | "none";
  secure: boolean;
  domain?: string;
}

export interface CookieCase {
  why: string;
  settings: RoutingPolicySettings;
  request: PolicyRequest;
  /** Evaluate with the framework's development flag on. */
  dev?: boolean;
  /** The cookie the response writes, or `null` for no cookie written. */
  expected: WrittenCookie | null;
  /** The locale both the middleware and the server helper resolve. */
  locale: string;
}

export const COOKIE_CONTROL_CASES: readonly CookieCase[] = [
  {
    why: "the defaults: a year, lax, secure, the framework's name",
    settings: {},
    request: { path: "/de/about" },
    locale: "de",
    expected: {
      name: DEFAULT_COOKIE,
      value: "de",
      maxAge: 31536000,
      sameSite: "lax",
      secure: true,
    },
  },
  {
    why: "every attribute of the localeCookie object",
    settings: {
      localeCookie: {
        name: "LANG",
        maxAge: 600,
        secure: false,
        sameSite: "strict",
        domain: ".example.com",
      },
    },
    request: { path: "/de/about" },
    locale: "de",
    expected: {
      name: "LANG",
      value: "de",
      maxAge: 600,
      sameSite: "strict",
      secure: false,
      domain: ".example.com",
    },
  },
  {
    why: "a localeCookie string renames the cookie and keeps the default attributes",
    settings: { localeCookie: "LANG" },
    request: { path: "/uk/about" },
    locale: "uk",
    expected: { name: "LANG", value: "uk", maxAge: 31536000, sameSite: "lax", secure: true },
  },
  {
    why: "localeCookie: false writes nothing",
    settings: { localeCookie: false },
    request: { path: "/de/about" },
    locale: "de",
    expected: null,
  },
  {
    why: "development drops Secure so localhost over HTTP keeps the cookie",
    settings: { localeCookie: { secure: true } },
    request: { path: "/de/about" },
    locale: "de",
    dev: true,
    expected: {
      name: DEFAULT_COOKIE,
      value: "de",
      maxAge: 31536000,
      sameSite: "lax",
      secure: false,
    },
  },
  {
    why: "nothing is written when the request cookie already holds the locale",
    settings: {},
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    locale: "de",
    expected: null,
  },
  {
    why: "detection off still persists the path's locale",
    settings: { localeDetection: false },
    request: { path: "/fr/about" },
    locale: "fr",
    expected: {
      name: DEFAULT_COOKIE,
      value: "fr",
      maxAge: 31536000,
      sameSite: "lax",
      secure: true,
    },
  },
];

// ---------------------------------------------------------------------------
// B10 — the server helper's result and its `ns` option
// ---------------------------------------------------------------------------

/** The catalog every B10 row reads. `defaultNs` is `common`. */
export const HELPER_DEFAULT_NS = "common";
export const HELPER_CATALOGS: Record<string, Record<string, string>> = {
  "en:common": { title: "Common EN", onlyCommon: "yes" },
  "en:admin": { title: "Admin EN" },
  "de:common": { title: "Common DE", onlyCommon: "ja" },
  "de:admin": { title: "Admin DE" },
};

export interface HelperCase {
  why: string;
  /** The options object handed to `getI18n(…)` / `useTranslation(event, …)`. */
  options: { locale: string; ns?: string };
  /** Each call made on the result, and what it must return. */
  calls: ReadonlyArray<
    | { t: string; params?: { ns?: string }; expected: string }
    | { has: string; params?: { ns?: string; locale?: string }; expected: boolean }
  >;
}

/** The result's members, sorted: the shape both helpers return. */
export const HELPER_RESULT_KEYS = ["hasTranslation", "locale", "t"] as const;

export const SERVER_HELPER_CASES: readonly HelperCase[] = [
  {
    why: "no ns binds defaultNs",
    options: { locale: "de" },
    calls: [
      { t: "title", expected: "Common DE" },
      { has: "onlyCommon", expected: true },
    ],
  },
  {
    why: "ns binds that namespace into t() and hasTranslation()",
    options: { locale: "de", ns: "admin" },
    calls: [
      { t: "title", expected: "Admin DE" },
      { has: "onlyCommon", expected: false },
    ],
  },
  {
    why: "a per-call ns overrides the bound one",
    options: { locale: "en", ns: "admin" },
    calls: [
      { t: "title", params: { ns: "common" }, expected: "Common EN" },
      { has: "onlyCommon", params: { ns: "common" }, expected: true },
    ],
  },
  {
    why: "an empty ns counts as not given",
    options: { locale: "en", ns: "" },
    calls: [{ t: "title", expected: "Common EN" }],
  },
  {
    // `fr` has no catalog at all, so only the call's own locale can make this false.
    why: "hasTranslation takes a locale of its own",
    options: { locale: "en" },
    calls: [
      { has: "onlyCommon", expected: true },
      { has: "onlyCommon", params: { locale: "fr" }, expected: false },
    ],
  },
];

// ---------------------------------------------------------------------------
// Routing contract 2.4 — the response: status, Location, the cookie written.
// ---------------------------------------------------------------------------

/** The settings of a 2.4 row: the B6 vocabulary plus the prefix mode and the map. */
export interface ResponseSettings extends RoutingPolicySettings {
  localePrefix?: "always" | "as-needed" | "never";
  pathnames?: Record<string, Record<string, string>>;
}

/** What the adapter answers. */
export interface PolicyResponse {
  /** 200 shows a page; 307 redirects (in Nuxt's browser router: a redirect without HTTP). */
  status: 200 | 307;
  /** The redirect target: path and query, no origin. `null` for a 200. */
  location: string | null;
  /** The locale the page renders in (for a redirect: the locale it redirects to). */
  locale: string;
  /** The locale cookie the response (or, in Next, the browser) writes; `null`: none. */
  cookie: string | null;
}

export interface ResponseCase {
  why: string;
  settings: ResponseSettings;
  request: PolicyRequest;
  /**
   * `document`: a page load. `client`: a navigation of the browser's router: Nuxt runs
   * its route middleware in the browser; Next's router fetches through the middleware
   * and the routing provider writes the cookie in the browser.
   */
  kind: "document" | "client";
  /** For a `client` row: the path the browser is on before the navigation. */
  from?: string;
  expected: PolicyResponse;
  /**
   * A NAMED difference: the adapter that cannot run this row, and why. The only way a
   * row is not run; each runner counts the rows it ran against this matrix.
   */
  differs?: { next?: string; nuxt?: string };
}

const AS_NEEDED = { localePrefix: "as-needed" } as const;
const page = (locale: string, cookie: string | null = null): PolicyResponse => ({
  status: 200,
  location: null,
  locale,
  cookie,
});
const to = (location: string, locale: string, cookie: string | null = null): PolicyResponse => ({
  status: 307,
  location,
  locale,
  cookie,
});

/**
 * One row of 2.4 written once with its answer under each `redirectOn`, expanded into
 * three rows: the option left out (it must answer as `"root"`), `"root"` and `"all"`.
 */
function underEach(
  row: Omit<ResponseCase, "expected" | "why"> & {
    why: string;
    root: PolicyResponse;
    all: PolicyResponse;
  },
): ResponseCase[] {
  const { root, all, why, settings, ...rest } = row;
  const detection = settings.localeDetection || undefined;
  return [
    { ...rest, why: `${why} [redirectOn unset]`, settings, expected: root },
    ...(["root", "all"] as const).map((redirectOn) => ({
      ...rest,
      why: `${why} [redirectOn: "${redirectOn}"]`,
      settings: { ...settings, localeDetection: { ...detection, redirectOn } },
      expected: redirectOn === "root" ? root : all,
    })),
  ];
}

const LATER_NUXT_PATHNAMES =
  "nuxt: `pathnames` arrives with lot B (the module throws `later` today)";
/** A row the Next adapter lot turns on: the core routes `[param]` segments, the adapter still throws `later`. */
const PENDING_NEXT_PATTERNS =
  "pending: the Next adapter lot of lot B (`[param]` segments throw `later` in the adapter until it lands)";
/** A row the Nuxt adapter lot turns on. */
const PENDING_NUXT =
  "pending: the Nuxt adapter lot of lot B (`comvi.pathnames` throws `later` in the module until it lands)";
/** Lot B's pathnames rows (routing contract §6): one map, every segment kind. */
const PATHNAMES = {
  "/about": { de: "/ueber-uns", fr: "/a-propos" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/news/[id]": { de: "/neu/[id]" },
  "/news/sale": { de: "/rabatt" },
};
const WITH_MAP = { ...AS_NEEDED, pathnames: PATHNAMES } as const;
/** The literal part of the map: rows on it run in Next today. */
const LITERAL = { ...AS_NEEDED, pathnames: { "/about": PATHNAMES["/about"] } } as const;
const DE = { [DEFAULT_COOKIE]: "de" };

export const RESPONSE_CASES: readonly ResponseCase[] = [
  // The table of 2.4, `as-needed`, `defaultLocale: "en"`.
  ...underEach({
    why: "/ with a de cookie",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/de", "de"),
    all: to("/de", "de"),
  }),
  ...underEach({
    why: "/about with a de cookie",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: page("en"),
    all: to("/de/about", "de"),
  }),
  ...underEach({
    why: "/about with no cookie and Accept-Language de",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/about", headers: { "accept-language": "de" } },
    root: page("en"),
    all: to("/de/about", "de", "de"),
  }),
  ...underEach({
    why: "then / with no cookie and Accept-Language de",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/", headers: { "accept-language": "de" } },
    root: to("/de", "de", "de"),
    all: to("/de", "de", "de"),
  }),
  ...underEach({
    why: "/de/about with an en cookie",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("de", "de"),
    all: page("de", "de"),
  }),
  ...underEach({
    why: '/about?lang=fr with a de cookie, order ["cookie", "query"]',
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: { order: ["cookie", "query"], queryParam: "lang" } },
    request: { path: "/about", query: { lang: "fr" }, cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/fr/about?lang=fr", "fr", "fr"),
    all: to("/de/about?lang=fr", "de"),
  }),
  ...underEach({
    why: "a plain link from /de/about to /about with a de cookie",
    kind: "client",
    from: "/de/about",
    settings: AS_NEEDED,
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: page("en"),
    all: to("/de/about", "de"),
  }),
  ...underEach({
    why: "a plain link from /about to /de/about with an en cookie",
    kind: "client",
    from: "/about",
    settings: AS_NEEDED,
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("de", "de"),
    all: page("de", "de"),
  }),
  ...underEach({
    why: "a named switch to en from /de/about: the request /en/about with a de cookie",
    kind: "client",
    from: "/de/about",
    settings: AS_NEEDED,
    request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/about", "en", "en"),
    all: to("/about", "en", "en"),
  }),
  ...underEach({
    why: "after it, / with the en cookie: no loop between / and /de",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("en"),
    all: page("en"),
  }),
  ...underEach({
    why: "/en/about in a new tab with a de cookie",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/about", "en", "en"),
    all: to("/about", "en", "en"),
  }),
  {
    why: "/about with a de cookie and detection off",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: false },
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    expected: page("en"),
  },
  // `always` and `never`: `redirectOn` is accepted and changes nothing.
  ...underEach({
    why: "always: /about with a de cookie",
    kind: "document",
    settings: { localePrefix: "always" },
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/de/about", "de"),
    all: to("/de/about", "de"),
  }),
  ...underEach({
    why: "always: /about with no cookie",
    kind: "document",
    settings: { localePrefix: "always" },
    request: { path: "/about" },
    root: to("/en/about", "en", "en"),
    all: to("/en/about", "en", "en"),
  }),
  ...underEach({
    why: "never: /about with a de cookie",
    kind: "document",
    settings: { localePrefix: "never" },
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: page("de"),
    all: page("de"),
  }),
  // Readable slugs, compared and emitted in the encoded form (2.3).
  {
    why: "a Cyrillic slug, requested encoded, shows its page",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/about": { uk: "/про-нас", de: "/über-uns" } } },
    request: { path: "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81" },
    expected: page("uk", "uk"),
    differs: { nuxt: LATER_NUXT_PATHNAMES },
  },
  {
    why: "the canonical path redirects to the encoded umlaut slug",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/about": { uk: "/про-нас", de: "/über-uns" } } },
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    expected: to("/de/%C3%BCber-uns", "de"),
    differs: { nuxt: LATER_NUXT_PATHNAMES },
  },
  // Lot B, localized pathnames (routing contract 2.4 and §6), `as-needed`, cookie `de`
  // where the row is about a German URL so that no cookie is written.
  {
    why: "pathnames: a literal slug shows its page",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/ueber-uns", cookies: DE },
    expected: page("de"),
    differs: { nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: another locale's literal slug redirects to this locale's",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/a-propos", cookies: DE },
    expected: to("/de/ueber-uns", "de"),
    differs: { nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: /en/ueber-uns under as-needed is ONE redirect to /about, not two",
    kind: "document",
    settings: LITERAL,
    request: { path: "/en/ueber-uns" },
    expected: to("/about", "en", "en"),
    differs: { nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: a page nested under a mapped one inherits nothing",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/about/team", cookies: DE },
    expected: page("de"),
    differs: { nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: a correctly prefixed path in no locale: zero redirects",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/missing", cookies: DE },
    expected: page("de"),
    differs: { nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: a [slug] page shows under its localized template",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/artikel/hello", cookies: DE },
    expected: page("de"),
    differs: { next: PENDING_NEXT_PATTERNS, nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: the canonical [slug] path redirects to the localized one",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/blog/hello", cookies: DE },
    expected: to("/de/artikel/hello", "de"),
    differs: { next: PENDING_NEXT_PATTERNS, nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: a [...path] page keeps every segment",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/docs/a/b", cookies: DE },
    expected: to("/de/doku/a/b", "de"),
    differs: { next: PENDING_NEXT_PATTERNS, nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: /de/neu/sale is ONE redirect to the canonical owner's /de/rabatt",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/neu/sale", cookies: DE },
    expected: to("/de/rabatt", "de"),
    differs: { next: PENDING_NEXT_PATTERNS, nuxt: PENDING_NUXT },
  },
  {
    why: "pathnames: the dynamic page keeps the ids no other page owns",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/neu/7", cookies: DE },
    expected: page("de"),
    differs: { next: PENDING_NEXT_PATTERNS, nuxt: PENDING_NUXT },
  },
  {
    // Named limit (design note D.3): without a cookie the unprefixed URL cannot carry
    // the choice, so detection runs again on /about: 307 /about, then 307 /de/about.
    why: "named limit, localeCookie: false: /en/about redirects to /about, which detection redirects again",
    kind: "document",
    settings: {
      ...AS_NEEDED,
      localeCookie: false,
      localeDetection: { redirectOn: "all" },
      pathnames: LITERAL.pathnames,
    },
    request: { path: "/en/about", headers: { "accept-language": "de" } },
    expected: to("/about", "en"),
    differs: { nuxt: PENDING_NUXT },
  },
];

/**
 * Allowed routing keys (routing contract 2.1) that no matrix row sets, each with the
 * reason. Every other allowed key either changes a row of this matrix or is one of the
 * keys a later 0.8 release implements, which throw `later` until then. Walked by
 * `routing-allowed-keys.test.ts` in both adapters.
 */
export const ALLOWED_KEY_EXCEPTIONS: Readonly<Record<string, string>> = {
  locales: "every row has it: the matrix's fixed routing (POLICY_LOCALES)",
  defaultLocale: "every row has it: the matrix's fixed routing (POLICY_DEFAULT_LOCALE)",
  detectLocale:
    "next only, a function: step 1 of 2.4, pinned in packages/next/tests/middleware.test.ts",
};

/** Every key the rows of this matrix set, top level and inside `localeDetection`. */
export function keysTheMatrixSets(): Set<string> {
  const keys = new Set<string>();
  const rows: Array<{ settings: object }> = [
    ...DETECTION_PRECEDENCE_CASES,
    ...COOKIE_CONTROL_CASES,
    ...RESPONSE_CASES,
  ];
  for (const { settings } of rows) {
    for (const [key, value] of Object.entries(settings)) {
      keys.add(key);
      if (key === "localeDetection" && value) {
        for (const inner of Object.keys(value)) keys.add(`localeDetection.${inner}`);
      }
    }
  }
  return keys;
}
