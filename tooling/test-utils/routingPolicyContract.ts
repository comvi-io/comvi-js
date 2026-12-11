/**
 * The routing-policy contract `@comvi/next` and `@comvi/nuxt` share: the same
 * settings and the same request must produce the same answer in both.
 *
 * Every row runs through BOTH middlewares (next's `createMiddleware`, nuxt's
 * global route middleware; the B6/B8 rows also through nuxt's
 * `useTranslation(event)`), from thin fixtures:
 * `packages/next/tests/routing-policy-contract.test.ts` and
 * `packages/nuxt/tests/routing-policy-contract.test.ts`. A row cannot be fixed
 * for one adapter while the other fails. See `docs/design/next-nuxt-parity.md`.
 *
 * Settings use the shared vocabulary, `localeCookie` and `localeDetection`,
 * exactly as an app writes them. Both packages default the cookie name to
 * {@link DEFAULT_COOKIE}; a row that relies on the default says so by name.
 *
 * The B6/B8 rows request `/` for a prefixless path; the prefixless non-root
 * path is the subject of {@link RESPONSE_CASES} (routing contract 2.4, with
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
  /**
   * D1: the request's `Host` (routing contract 5.4). Absent: the adapter's test host, which is
   * no configured domain.
   */
  host?: string;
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
    why: "the header source reads nothing without headerName",
    settings: { localeDetection: { order: ["header", "cookie"] } },
    request: { path: "/", cookies: { [DEFAULT_COOKIE]: "de" }, headers: { "x-locale": "uk" } },
    expected: "de",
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
// Routing contract 2.4 — the response: status, Location, the cookie written.
// ---------------------------------------------------------------------------

/** The settings of a 2.4 row: the B6 vocabulary plus the prefix mode and the map. */
export interface ResponseSettings extends RoutingPolicySettings {
  localePrefix?: "always" | "as-needed" | "never" | "prefix-and-default";
  /** 5.6: custom prefixes by locale code */
  localePrefixes?: Record<string, string>;
  /** 5.4: the domains (Next: data in `defineRouting` plus `use: [domains()]`; Nuxt: the module key) */
  domains?: Array<{ domain: string; defaultLocale: string; locales: string[] }>;
  /** 5.4: read `X-Forwarded-Host` */
  trustForwardedHost?: boolean;
  /**
   * 5.9: the `Link` header (Next: `use: [alternateLinks(...)]`; Nuxt: the module key). Without
   * domains its `origin` (review S5: never a request header); with domains `true`.
   */
  alternateLinks?: true | { origin: string };
  /** `false` for a page outside i18n, a locale `false` for a page switched off there (5.3) */
  pathnames?: Record<string, Record<string, string | false> | false>;
  /** 5.7: the slash of every generated URL and `Location`; unset: as written */
  trailingSlash?: boolean;
  /** 5.9: the status of a redirect whose locale is the path's and that writes no cookie */
  redirectStatusCode?: 301 | 302 | 303 | 307 | 308;
}

/** What the adapter answers. */
export interface PolicyResponse {
  /**
   * 200 shows a page; 307 redirects (in Nuxt's browser router: a redirect without HTTP); 404
   * is the routing's own not-found (5.3: a page switched off in the locale, a page outside
   * i18n with a prefix).
   */
  status: 200 | 301 | 302 | 303 | 307 | 308 | 404;
  /**
   * The redirect target: path and query, no origin; an absolute URL for a redirect to another
   * domain (5.4). `null` for a 200 and a 404.
   */
  location: string | null;
  /**
   * The locale the page renders in (for a redirect: the locale it redirects to; for a 404: the
   * locale the not-found page renders in). `null`: the request bypasses i18n entirely (5.3, a
   * page outside i18n): no locale, no cookie, no rewrite, no redirect.
   */
  locale: string | null;
  /** The locale cookie the response (or, in Next, the browser) writes; `null`: none. */
  cookie: string | null;
  /** 5.9: the `Link` header the response carries; `null`: none; absent: not asserted. */
  link?: string | null;
  /**
   * For a redirect: the answer to following its `Location` once, as the same kind of
   * request, with the cookie the first response wrote. A redirect that undoes the locale
   * its own URL named would show here as a second redirect.
   */
  then?: PolicyResponse;
}

export interface ResponseCase {
  why: string;
  settings: ResponseSettings;
  request: PolicyRequest;
  /**
   * - `document`: a page load (`Sec-Fetch-Dest: document`).
   * - `client`: a navigation of the browser's router by a plain link: Nuxt runs its route
   *   middleware in the browser; Next's router fetches through the middleware
   *   (`Sec-Fetch-Dest: empty`) and the routing provider writes the cookie in the browser.
   * - `switch`: a named switch (`<Link locale>`, `push(href, { locale })`,
   *   `useSwitchLocalePath()`, `<NuxtLinkLocale locale>`) to the request's URL.
   * - `fetch`: a request the browser makes without navigating (a prefetch, a background
   *   fetch of a page): `Sec-Fetch-Dest` present and not `document`. Nothing writes.
   */
  kind: "document" | "client" | "switch" | "fetch";
  /** For a `client` or `switch` row: the path the browser is on before the navigation. */
  from?: string;
  /**
   * A `switch` row whose link has no URL (5.3: `""` for a locale where the page is `false`):
   * the locale the link names. Its `request.path` is `""`: nothing is requested, navigated,
   * prefetched or written, and `expected` is the page the browser stays on (`from`).
   */
  switchTo?: string;
  /** For a `switchTo` row: how the app triggers it (`<Link>`, a prefetch of that link, `push`/`replace`). */
  switchBy?: "link" | "prefetch" | "push";
  /** Next only: the locale the app's own `detectLocale` returns for the request (step 1 of 2.4). */
  detectLocale?: string;
  expected: PolicyResponse;
  /**
   * A NAMED difference: the adapter that cannot run this row, and why. The only way a
   * row is not run; each runner counts the rows it ran against this matrix.
   */
  differs?: { next?: string; nuxt?: string };
}

const AS_NEEDED = { localePrefix: "as-needed" } as const;
const notFound = (locale: string): PolicyResponse => ({
  status: 404,
  location: null,
  locale,
  cookie: null,
});
/** 5.3: i18n bypassed entirely. */
const BYPASS: PolicyResponse = { status: 200, location: null, locale: null, cookie: null };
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
const EN = { [DEFAULT_COOKIE]: "en" };
/** `never` with a translated template: one unprefixed route table for every locale. */
const NEVER_MAP = {
  localePrefix: "never",
  pathnames: { "/blog/[slug]": PATHNAMES["/blog/[slug]"] },
} as const;

/** The rows of 5.3 (`false`, routing contract §5.12, each bullet of the critic's revision 10). */
/** 5.7's dot rule: a page whose last segment has a dot. */
const DOTTED = { "/files/report.pdf": { de: "/dateien/bericht.pdf" } } as const;
/** 5.9: a page whose canonical owner is outside i18n, reached by its en and de spellings. */
const OUTSIDE_OWNER = {
  ...AS_NEEDED,
  pathnames: { "/news/[id]": { en: "/nachrichten/[id]", de: "/neu/[id]" }, "/news/sale": false },
} as const;
const ABOUT_OFF_DE = { "/about": { de: false, fr: "/a-propos" } } as const;
const ALL = { redirectOn: "all" } as const;

/**
 * The rows of lot D1 (5.4 domains, 5.6 custom prefixes, 5.11 `prefix-and-default`, 5.9 the
 * `Link` header): the core answers them (`locale-routing/tests/matrix-d1.test.ts`); both adapter
 * lots of D1 turned them on (lots D1-Next and D1-Nuxt).
 */
/** 5.4: a.test (en, also de), b.test (home of de), c.test:8080 (fr, uk). */
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr", "uk"] },
];
const PAD = { localePrefix: "prefix-and-default" } as const;
const UA = { localePrefixes: { uk: "/ua" } } as const;
const LINKS_ABOUT =
  '<https://a.test/about>; rel="alternate"; hreflang="en", <https://a.test/de/about>; rel="alternate"; hreflang="de", <https://a.test/fr/about>; rel="alternate"; hreflang="fr", <https://a.test/uk/about>; rel="alternate"; hreflang="uk", <https://a.test/about>; rel="alternate"; hreflang="x-default"';

function D1_ROWS(): ResponseCase[] {
  const rows: Array<Omit<ResponseCase, "differs">> = [
    // 5.11
    {
      why: "5.11: /en/about (the default WITH its prefix) is 200 and records the cookie",
      kind: "document",
      settings: PAD,
      request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: page("en", "en"),
    },
    {
      why: "5.11: /about is the default's public URL (step 4: implied, no cookie)",
      kind: "document",
      settings: PAD,
      request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: page("en"),
    },
    {
      why: "5.11: / with a de cookie detects as under as-needed",
      kind: "document",
      settings: PAD,
      request: { path: "/", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: { ...to("/de", "de"), then: page("de") },
    },
    {
      why: '5.11: redirectOn "all" detects on /about',
      kind: "document",
      settings: { ...PAD, localeDetection: { redirectOn: "all" } },
      request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: { ...to("/de/about", "de"), then: page("de") },
    },
    {
      why: "5.11: the named switch to en keeps its prefix, now without a redirect",
      kind: "switch",
      from: "/de/about",
      settings: PAD,
      request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: page("en", "en"),
    },
    {
      why: "5.11 × 5.9: /EN/about keeps the default's prefix: the configured status, no cookie (the target's load writes)",
      kind: "document",
      settings: { ...PAD, redirectStatusCode: 308 },
      request: { path: "/EN/about" },
      expected: { status: 308, location: "/en/about", locale: "en", cookie: null },
    },
    {
      why: "5.11: canonical and hreflang do not shift: the Link header names /about for en and x-default",
      kind: "document",
      settings: { ...PAD, alternateLinks: { origin: "https://a.test" } },
      request: { path: "/en/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: { ...page("en"), link: LINKS_ABOUT },
    },
    // 5.6
    {
      why: "5.6: /ua/about is uk (the prefix names the code; the cookie keeps the code)",
      kind: "document",
      settings: UA,
      request: { path: "/ua/about" },
      expected: page("uk", "uk"),
    },
    {
      why: "5.6: without localePrefixes, /ua/about names no locale (the default's path)",
      kind: "document",
      settings: {},
      request: { path: "/ua/about" },
      expected: page("en"),
    },
    {
      why: "5.6: /uk/about with the prefix /ua is no locale: it goes as written (the default's path; the framework decides its 404)",
      kind: "document",
      settings: UA,
      request: { path: "/uk/about", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: page("en"),
    },
    {
      why: "5.6: / with a uk cookie redirects to the custom prefix",
      kind: "document",
      settings: UA,
      request: { path: "/", cookies: { [DEFAULT_COOKIE]: "uk" } },
      expected: { ...to("/ua", "uk"), then: page("uk") },
    },
    {
      why: "5.6: under never accepted and inert",
      kind: "document",
      settings: { ...UA, localePrefix: "never" },
      request: { path: "/ua/about", cookies: { [DEFAULT_COOKIE]: "uk" } },
      expected: page("uk"),
    },
    // 5.4 and its revision-10 clarifications
    {
      why: "5.4: a.test serves de with its prefix",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/de/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: page("de"),
    },
    {
      why: "5.4: without domains the host chooses nothing (b.test is the default's)",
      kind: "document",
      settings: {},
      request: { path: "/about", host: "b.test" },
      expected: page("en"),
    },
    {
      why: "5.4: step 4 on b.test gives the domain's default",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "b.test" },
      expected: page("de"),
    },
    {
      why: "5.4: on / detection chooses among the domain's locales (a cookie for another domain's locale is not one)",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/", host: "b.test", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: page("de", "de"),
    },
    {
      why: "5.4: Accept-Language on / is matched against the domain's locales",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/", host: "a.test", headers: { "accept-language": "fr,de;q=0.5" } },
      expected: { ...to("/de", "de", "de"), then: page("de") },
    },
    {
      why: "5.4: /fr/… on a foreign domain is a 307 to fr's home, prefixed, no cookie; the destination writes and drops its default's prefix",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/fr/about", host: "b.test", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: {
        ...to("https://c.test:8080/fr/about", "fr"),
        then: { ...to("/about", "fr", "fr"), then: page("fr") },
      },
    },
    {
      why: "5.4: a cross-domain redirect and a pathname redirect coincide: ONE response carries both",
      kind: "document",
      settings: { domains: DOMAINS, pathnames: { "/about": { fr: "/a-propos" } } },
      request: { path: "/fr/about", host: "a.test" },
      expected: {
        ...to("https://c.test:8080/fr/a-propos", "fr"),
        then: { ...to("/a-propos", "fr", "fr"), then: page("fr") },
      },
    },
    {
      why: "5.4: the named switch keeps the prefix across domains; the destination drops it and writes",
      kind: "switch",
      from: "/about",
      settings: { domains: DOMAINS },
      request: { path: "/fr/about", host: "c.test:8080" },
      expected: { ...to("/about", "fr", "fr"), then: page("fr") },
    },
    {
      why: "5.4: an unknown host is as without domains",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/fr/about", host: "x.test", cookies: { [DEFAULT_COOKIE]: "fr" } },
      expected: page("fr"),
    },
    {
      why: "5.4: the host is compared without case",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "B.TEST" },
      expected: page("de"),
    },
    {
      why: "5.4: the host is compared with its port (c.test without :8080 is unknown)",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "c.test" },
      expected: page("en"),
    },
    {
      why: "5.4: X-Forwarded-Host is ignored without trustForwardedHost",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "a.test", headers: { "x-forwarded-host": "b.test" } },
      expected: page("en"),
    },
    {
      why: "5.4: X-Forwarded-Host is the host with trustForwardedHost",
      kind: "document",
      settings: { domains: DOMAINS, trustForwardedHost: true },
      request: { path: "/about", host: "a.test", headers: { "x-forwarded-host": "b.test" } },
      expected: page("de"),
    },
    // 5.9: the Link header on continued responses only
    {
      why: "5.9: the Link header on a continued response, absolute on the request's origin",
      kind: "document",
      settings: { alternateLinks: { origin: "https://a.test" } },
      request: { path: "/about", host: "a.test" },
      expected: { ...page("en"), link: LINKS_ABOUT },
    },
    {
      why: "5.9: no Link header on a redirect",
      kind: "document",
      settings: { alternateLinks: { origin: "https://a.test" } },
      request: { path: "/en/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: { ...to("/about", "en"), link: null },
    },
    {
      why: "5.9: no Link header on the routing's own 404 (a page false in the locale)",
      kind: "document",
      settings: {
        alternateLinks: { origin: "https://a.test" },
        pathnames: { "/about": { de: false } },
      },
      request: { path: "/de/about", host: "a.test" },
      expected: { ...notFound("de"), link: null },
    },
    {
      why: "5.9: no Link header under never without domains (one URL serves every locale)",
      kind: "document",
      settings: { alternateLinks: { origin: "https://a.test" }, localePrefix: "never" },
      request: { path: "/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: { ...page("en"), link: null },
    },
    {
      why: "5.9 with 5.4: every locale on its home, x-default the top default's home",
      kind: "document",
      settings: { alternateLinks: true, domains: DOMAINS },
      request: { path: "/about", host: "b.test" },
      expected: {
        ...page("de"),
        link: '<https://a.test/about>; rel="alternate"; hreflang="en", <https://b.test/about>; rel="alternate"; hreflang="de", <https://c.test:8080/about>; rel="alternate"; hreflang="fr", <https://c.test:8080/uk/about>; rel="alternate"; hreflang="uk", <https://a.test/about>; rel="alternate"; hreflang="x-default"',
      },
    },
    // review S1: `false` for a locale that is no domain's default works with domains
    {
      why: "5.4 × 5.3: { uk: false } (uk is no domain's default): /uk/about on c.test is 404",
      kind: "document",
      settings: { domains: DOMAINS, pathnames: { "/about": { uk: false } } },
      request: { path: "/uk/about", host: "c.test:8080" },
      expected: notFound("uk"),
    },
    {
      why: "5.4 × 5.3: /uk/about on a.test (which does not serve uk) is 404 too, not a redirect",
      kind: "document",
      settings: { domains: DOMAINS, pathnames: { "/about": { uk: false } } },
      request: { path: "/uk/about", host: "a.test" },
      expected: notFound("uk"),
    },
    {
      why: '5.4 × 5.3: under "all" a uk cookie on c.test reselects among the domain\'s locales: fr',
      kind: "document",
      settings: {
        domains: DOMAINS,
        pathnames: { "/about": { uk: false } },
        localeDetection: { redirectOn: "all" },
      },
      request: { path: "/about", host: "c.test:8080", cookies: { [DEFAULT_COOKIE]: "uk" } },
      expected: page("fr"),
    },
    {
      why: "5.4 × 5.3 × 5.9: the Link header leaves out the locale that is false",
      kind: "document",
      settings: { domains: DOMAINS, alternateLinks: true, pathnames: { "/about": { uk: false } } },
      request: { path: "/about", host: "c.test:8080" },
      expected: {
        ...page("fr"),
        link: '<https://a.test/about>; rel="alternate"; hreflang="en", <https://b.test/about>; rel="alternate"; hreflang="de", <https://c.test:8080/about>; rel="alternate"; hreflang="fr", <https://a.test/about>; rel="alternate"; hreflang="x-default"',
      },
    },
    // review N12, N1, N7: the crossings
    {
      why: '5.4 × redirectOn "all": a de cookie on a.test redirects to /de/about there',
      kind: "document",
      settings: { domains: DOMAINS, localeDetection: { redirectOn: "all" } },
      request: { path: "/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: { ...to("/de/about", "de"), then: page("de") },
    },
    {
      why: "5.4 × never: a de cookie on a.test shows German at /about",
      kind: "document",
      settings: { domains: DOMAINS, localePrefix: "never" },
      request: { path: "/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "de" } },
      expected: page("de"),
    },
    {
      why: "5.4 × never × 5.9 (N7): one hreflang per URL, uk shares c.test's URL with its default fr and is left out",
      kind: "document",
      settings: { domains: DOMAINS, localePrefix: "never", alternateLinks: true },
      request: { path: "/about", host: "a.test", cookies: { [DEFAULT_COOKIE]: "en" } },
      expected: {
        ...page("en"),
        link: '<https://a.test/about>; rel="alternate"; hreflang="en", <https://b.test/about>; rel="alternate"; hreflang="de", <https://c.test:8080/about>; rel="alternate"; hreflang="fr", <https://a.test/about>; rel="alternate"; hreflang="x-default"',
      },
    },
    {
      why: "5.4 × 5.6: /ua/about on a.test (uk not served) goes to uk's home with the custom prefix",
      kind: "document",
      settings: { domains: DOMAINS, localePrefixes: { uk: "/ua" } },
      request: { path: "/ua/about", host: "a.test" },
      expected: { ...to("https://c.test:8080/ua/about", "uk"), then: page("uk", "uk") },
    },
    {
      why: "5.4 × 5.11: on b.test /de/about (the domain's default with its prefix) is 200",
      kind: "document",
      settings: { domains: DOMAINS, localePrefix: "prefix-and-default" },
      request: { path: "/de/about", host: "b.test" },
      expected: page("de", "de"),
    },
    {
      why: "5.4 × 5.9: the Link header of a mapped page, translated, with a locale false",
      kind: "document",
      settings: {
        domains: DOMAINS,
        alternateLinks: true,
        pathnames: { "/about": { de: "/ueber", uk: false } },
      },
      request: { path: "/ueber", host: "b.test" },
      expected: {
        ...page("de"),
        link: '<https://a.test/about>; rel="alternate"; hreflang="en", <https://b.test/ueber>; rel="alternate"; hreflang="de", <https://c.test:8080/about>; rel="alternate"; hreflang="fr", <https://a.test/about>; rel="alternate"; hreflang="x-default"',
      },
    },
    {
      why: "5.4: an X-Forwarded-Host list: its first value is the host (with trustForwardedHost)",
      kind: "document",
      settings: { domains: DOMAINS, trustForwardedHost: true },
      request: {
        path: "/about",
        host: "a.test",
        headers: { "x-forwarded-host": "b.test, a.test" },
      },
      expected: page("de"),
    },
    {
      why: "5.4 (N4): an empty first X-Forwarded-Host value is Host",
      kind: "document",
      settings: { domains: DOMAINS, trustForwardedHost: true },
      request: { path: "/about", host: "a.test", headers: { "x-forwarded-host": ", b.test" } },
      expected: page("en"),
    },
    {
      why: "5.4 × 5.9 (N1): a cross-domain redirect is 307 whatever redirectStatusCode says",
      kind: "document",
      settings: { domains: DOMAINS, redirectStatusCode: 308 },
      request: { path: "/fr/about", host: "b.test" },
      expected: to("https://c.test:8080/fr/about", "fr"),
    },
  ];
  // review S4b: step 1 (Next's `detectLocale`) with domains, the HOST's default as its fallback
  const detector: Array<Omit<ResponseCase, "differs">> = [
    {
      why: "5.4 × step 1: a detector answer the host does not serve (en on b.test) is the host's default",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "b.test" },
      detectLocale: "en",
      expected: page("de", "de"),
    },
    {
      why: "5.4 × step 1: an invalid detector answer is the host's default, not the top default",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "b.test" },
      detectLocale: "xx",
      expected: page("de", "de"),
    },
    {
      why: "5.4 × step 1: a detector answer the host serves is kept (de on a.test)",
      kind: "document",
      settings: { domains: DOMAINS },
      request: { path: "/about", host: "a.test" },
      detectLocale: "de",
      expected: { ...to("/de/about", "de", "de"), then: page("de") },
    },
  ];
  return [
    // lots D1-Next and D1-Nuxt turned every row on (Nuxt: both runner modes)
    ...rows,
    ...detector.map((row) => ({
      ...row,
      differs: {
        nuxt: "next only: detectLocale is a function of createMiddleware; Nuxt has no such option",
      },
    })),
  ];
}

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
    root: { ...to("/fr/about?lang=fr", "fr", "fr"), then: page("fr") },
    // The redirect names de: the stale `lang=fr` would select fr on the next request.
    all: { ...to("/de/about?lang=de", "de"), then: page("de") },
  }),
  ...underEach({
    why: "/en/about?lang=de&x=1 (the prefix wins): the redirect sets lang=en, keeps x",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: { queryParam: "lang" } },
    request: { path: "/en/about", query: { lang: "de", x: "1" } },
    root: { ...to("/about?lang=en&x=1", "en", "en"), then: page("en") },
    all: { ...to("/about?lang=en&x=1", "en", "en"), then: page("en") },
  }),
  ...underEach({
    why: "/about?x=1 with a de cookie: a query without the locale parameter is kept as it is",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: { queryParam: "lang" } },
    request: { path: "/about", query: { x: "1" }, cookies: { [DEFAULT_COOKIE]: "de" } },
    root: page("en"),
    all: { ...to("/de/about?x=1", "de"), then: page("de") },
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
    why: "a plain link from /de/about to /about?lang=en with a de cookie: shown, not recorded",
    kind: "client",
    from: "/de/about",
    settings: { ...AS_NEEDED, localeDetection: { queryParam: "lang" } },
    request: { path: "/about", query: { lang: "en" }, cookies: { [DEFAULT_COOKIE]: "de" } },
    root: page("en"),
    all: page("en"),
  }),
  ...underEach({
    why: "a named switch to en from /de/about: the request /en/about with a de cookie",
    kind: "switch",
    from: "/de/about",
    settings: AS_NEEDED,
    request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/about", "en", "en"),
    all: to("/about", "en", "en"),
  }),
  ...underEach({
    why: "a prefetch of a plain link to /en/about with a de cookie: the redirect, no cookie",
    kind: "fetch",
    settings: AS_NEEDED,
    request: { path: "/en/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    root: to("/about", "en"),
    all: to("/about", "en"),
  }),
  ...underEach({
    why: "a background fetch of /de/about with an en cookie: the page, no cookie",
    kind: "fetch",
    settings: AS_NEEDED,
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("de"),
    all: page("de"),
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
  {
    why: 'a plain link to /about, redirectOn "all", no cookie source, Accept-Language de',
    kind: "client",
    from: "/",
    settings: {
      ...AS_NEEDED,
      localeCookie: false,
      localeDetection: { order: ["accept-language"], redirectOn: "all" },
    },
    request: { path: "/about", headers: { "accept-language": "de" } },
    expected: to("/de/about", "de"),
    differs: {
      nuxt:
        "named difference: Nuxt's route middleware runs a client navigation in the browser, " +
        "which cannot read request headers (Accept-Language, a custom header); under " +
        '`redirectOn: "all"` a client navigation is decided by the cookie and the query only. ' +
        "It shows only when the cookie source is off or absent; a document load reads them.",
    },
  },
  ...underEach({
    why: "/about with a custom header x-locale: de (order header, cookie)",
    kind: "document",
    settings: {
      ...AS_NEEDED,
      localeDetection: { order: ["header", "cookie"], headerName: "x-locale" },
    },
    request: { path: "/about", headers: { "x-locale": "de" } },
    root: page("en"),
    all: { ...to("/de/about", "de", "de"), then: page("de") },
  }),
  ...underEach({
    why: "localeCookie: false, the switch URL /en/about with a de header: no record to carry it",
    kind: "document",
    settings: { ...AS_NEEDED, localeCookie: false },
    request: { path: "/en/about", headers: { "accept-language": "de" } },
    root: { ...to("/about", "en"), then: page("en") },
    all: { ...to("/about", "en"), then: { ...to("/de/about", "de"), then: page("de") } },
  }),
  ...underEach({
    why: "/de/about?lang=fr: the prefix wins over the query, the page is not redirected",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: { queryParam: "lang" } },
    request: { path: "/de/about", query: { lang: "fr" }, cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("de", "de"),
    all: page("de", "de"),
  }),
  {
    why: "/ with detection off, a de cookie and Accept-Language de: the default locale",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: false },
    request: {
      path: "/",
      cookies: { [DEFAULT_COOKIE]: "de" },
      headers: { "accept-language": "de" },
    },
    expected: page("en", "en"),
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
    why: "always: /de/about with an en cookie",
    kind: "document",
    settings: { localePrefix: "always" },
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: page("de", "de"),
    all: page("de", "de"),
  }),
  ...underEach({
    why: "never: a named switch to de from /about names it by its prefix: /de/about, an en cookie",
    kind: "switch",
    from: "/about",
    settings: { localePrefix: "never" },
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "en" } },
    root: { ...to("/about", "de", "de"), then: page("de") },
    all: { ...to("/about", "de", "de"), then: page("de") },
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
  },
  {
    why: "/de/about with a de cookie and no pathnames: the page",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    expected: page("de"),
  },
  {
    why: "the canonical path redirects to the encoded umlaut slug",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/about": { uk: "/про-нас", de: "/über-uns" } } },
    request: { path: "/de/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    expected: to("/de/%C3%BCber-uns", "de"),
  },
  // Lot B, localized pathnames (routing contract 2.4 and §6), `as-needed`, cookie `de`
  // where the row is about a German URL so that no cookie is written.
  {
    why: "pathnames: a literal slug shows its page",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/ueber-uns", cookies: DE },
    expected: page("de"),
  },
  {
    why: "pathnames: another locale's literal slug redirects to this locale's",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/a-propos", cookies: DE },
    expected: to("/de/ueber-uns", "de"),
  },
  {
    why: "pathnames: /en/ueber-uns under as-needed is ONE redirect to /about, not two",
    kind: "document",
    settings: LITERAL,
    request: { path: "/en/ueber-uns" },
    expected: to("/about", "en", "en"),
  },
  {
    why: "pathnames: a page nested under a mapped one inherits nothing",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/about/team", cookies: DE },
    expected: page("de"),
  },
  {
    why: "pathnames: a correctly prefixed path in no locale: zero redirects",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/missing", cookies: DE },
    expected: page("de"),
  },
  {
    why: "pathnames: a [slug] page shows under its localized template",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/artikel/hello", cookies: DE },
    expected: page("de"),
  },
  {
    why: "pathnames: the canonical [slug] path redirects to the localized one",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/blog/hello", cookies: DE },
    expected: to("/de/artikel/hello", "de"),
  },
  {
    why: "pathnames: a [...path] page keeps every segment",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/docs/a/b", cookies: DE },
    expected: to("/de/doku/a/b", "de"),
  },
  {
    why: "pathnames: /de/neu/sale is ONE redirect to the canonical owner's /de/rabatt",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/neu/sale", cookies: DE },
    expected: to("/de/rabatt", "de"),
  },
  {
    why: "pathnames: the dynamic page keeps the ids no other page owns",
    kind: "document",
    settings: WITH_MAP,
    request: { path: "/de/neu/7", cookies: DE },
    expected: page("de"),
  },
  // `never` (routing contract 2.4, the amended rule): a recognized prefix selects the
  // locale the rest is read in and is removed; prefixed or not, another locale's record on
  // the one unprefixed table is found, and the answer is ONE redirect to this locale's URL.
  {
    why: "pathnames, never: /en/artikel/x with an en cookie is ONE redirect to /blog/x",
    kind: "document",
    settings: NEVER_MAP,
    request: { path: "/en/artikel/x", cookies: EN },
    expected: to("/blog/x", "en"),
  },
  {
    why: "pathnames, never: /artikel/x with an en cookie is ONE redirect to /blog/x",
    kind: "document",
    settings: NEVER_MAP,
    request: { path: "/artikel/x", cookies: EN },
    expected: to("/blog/x", "en"),
  },
  // B1r2 item 5: a locale prefix in another case is the locale's URL, ONE redirect to the
  // configured case (as next-intl does), never a parameter value or a second page.
  {
    why: "case: /DE/about with a de cookie is ONE redirect to /de/about",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/DE/about", cookies: DE },
    expected: { ...to("/de/about", "de"), then: page("de") },
  },
  {
    why: "case: /EN/about under as-needed is ONE redirect to /about",
    kind: "document",
    settings: AS_NEEDED,
    request: { path: "/EN/about", cookies: EN },
    expected: { ...to("/about", "en"), then: page("en") },
  },
  {
    why: "case, pathnames: /DE with a root [section] page is ONE redirect to /de, not section=DE",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/[section]": {} } },
    request: { path: "/DE", cookies: DE },
    expected: to("/de", "de"),
  },
  {
    // NAMED LIMIT (B1r item 10): under `never` a recognized prefix is removed once per
    // request; the segment after it may be a real path segment that happens to be a
    // locale code, so it is not stripped in the same response. Two redirects, never three.
    why: "named limit, never: /en/en/q is TWO redirects, /en/q then /q",
    kind: "document",
    settings: { localePrefix: "never" },
    request: { path: "/en/en/q", cookies: EN },
    expected: { ...to("/en/q", "en"), then: { ...to("/q", "en"), then: page("en") } },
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
  },
  {
    // NAMED LIMIT (lot B-Next fix C5): a client-router fetch (an RSC request or a prefetch)
    // writes no cookie, a redirect included (lot A's rule), so under `redirectOn: "all"` the
    // cookie still selects de on the next request: two redirects.
    why: 'named limit, a fetch of /en/about with a de cookie, redirectOn "all": /about, then /de/ueber-uns',
    kind: "fetch",
    settings: { ...LITERAL, localeDetection: { redirectOn: "all" } },
    request: { path: "/en/about", cookies: DE },
    expected: { ...to("/about", "en"), then: to("/de/ueber-uns", "de") },
  },
  // 5.3, `false` (routing contract §5.12, the critic's revision-10 bullets, one row each).
  {
    why: "5.3 (state of the found page): /de/about, de switched off for the page, locale from the prefix: 404",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "/de/about", cookies: DE },
    expected: notFound("de"),
  },
  {
    why: '5.3 (one reselection): /about under "all" with a de cookie, de switched off: the default locale\'s page, no cookie written',
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: ALL, pathnames: ABOUT_OFF_DE },
    request: { path: "/about", cookies: DE },
    expected: page("en"),
  },
  {
    why: '5.3 (one reselection): /about under "all", de and the default switched off, no other source: 404',
    kind: "document",
    settings: {
      ...AS_NEEDED,
      localeDetection: ALL,
      pathnames: { "/about": { de: false, en: false } },
    },
    request: { path: "/about", cookies: DE },
    expected: notFound("de"),
  },
  {
    why: '5.3 (one reselection, same sources in the same order): /about under "all", cookie de switched off, Accept-Language fr: the French page',
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: ALL, pathnames: ABOUT_OFF_DE },
    request: { path: "/about", cookies: DE, headers: { "accept-language": "fr" } },
    expected: to("/fr/a-propos", "fr"),
  },
  {
    why: "5.3 (bypass): /admin, a page outside i18n, without a prefix under as-needed: no locale, cookie, rewrite or redirect",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/admin": false } },
    request: { path: "/admin", cookies: DE },
    expected: BYPASS,
  },
  {
    why: "5.3 (bypass, any mode): /admin under always: no redirect to a prefix",
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/admin": false } },
    request: { path: "/admin", cookies: DE },
    expected: BYPASS,
  },
  {
    why: "5.3 (bypass, any mode): /admin under never with a de cookie",
    kind: "document",
    settings: { localePrefix: "never", pathnames: { "/admin": false } },
    request: { path: "/admin", cookies: DE },
    expected: BYPASS,
  },
  {
    why: "5.3 (decided before the cookie and the navigation): a client navigation to /about, de switched off, cookie de, redirectOn all: the English page, nothing written",
    kind: "client",
    from: "/fr/a-propos",
    settings: { ...AS_NEEDED, localeDetection: ALL, pathnames: ABOUT_OFF_DE },
    request: { path: "/about", cookies: DE },
    expected: page("en"),
  },
  {
    why: '5.3 (the inert link): <Link locale="de"> / <NuxtLinkLocale locale="de"> to a page switched off in de: no href, no navigation, no prefetch, no cookie',
    kind: "switch",
    from: "/fr/a-propos",
    switchTo: "de",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "", cookies: { [DEFAULT_COOKIE]: "fr" } },
    expected: page("fr"),
  },
  {
    why: "5.3: /de/admin for a page outside i18n: 404",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/admin": false } },
    request: { path: "/de/admin", cookies: DE },
    expected: notFound("de"),
  },
  {
    why: '5.3 (deeper paths inherit nothing): "/admin": false does not cover /admin/users, which is the default locale\'s page',
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/admin": false } },
    request: { path: "/admin/users", cookies: DE },
    expected: page("en"),
  },
  {
    why: '5.3 (a whole section): "/admin/[...path]": false bypasses /admin/users',
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/admin/[...path]": false } },
    request: { path: "/admin/users", cookies: DE },
    expected: BYPASS,
  },
  {
    why: '5.3 (path functions): getPathname / localePath / useSwitchLocalePath() give "" for a locale where the page is switched off, with no warning; the switch is inert',
    kind: "switch",
    from: "/about",
    switchTo: "de",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "", cookies: EN },
    expected: page("en"),
  },
  // Review R2b S1: a named switch keeps the locale-code rule where the public URL drops the
  // prefix (`/en/de/help` would be redirected to `/de/help`, the German `/help`).
  {
    why: "R2b S1: a switch to the default locale of /[section]/help with section de has no URL (inert)",
    kind: "switch",
    from: "/de/de/help",
    switchTo: "en",
    settings: { ...AS_NEEDED, pathnames: { "/[section]/help": {} } },
    request: { path: "", cookies: DE },
    expected: page("de"),
    differs: {
      next: 'the runner\'s switcher is `<Link href={usePathname()} locale>`, and an href is read with its written prefix: "/de/help" names the page "/help" (README, Limits); `useSwitchLocalePath()` gives "" here (tests/review-r-fix.test.tsx)',
      nuxt: 'the runner also builds the switch from the string href (`useLocalePath("/de/de/help", "en")`), read with its written prefix as in Next; the switch of the route on screen, `useSwitchLocalePath()`, gives "" here (tests/switch-locale-code.test.ts)',
    },
  },
  // Owner 02.12.2026: a page missing in the visitor's language does not change their language
  // (the core's recordsLocale). Cases of FIX-reselection-cookie.md.
  {
    why: "reselection cookie (1): always, /about with a de cookie (de switched off): 307 /en/about, and its request keeps de",
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false } } },
    request: { path: "/about", cookies: DE },
    expected: { ...to("/en/about", "en"), then: page("en") },
  },
  {
    why: "reselection cookie (3): redirectOn all, /only with an en cookie (en switched off), Accept-Language uk: 307 /uk/only, nothing written",
    kind: "document",
    settings: { ...AS_NEEDED, localeDetection: ALL, pathnames: { "/only": { en: false } } },
    request: { path: "/only", cookies: EN, headers: { "accept-language": "uk" } },
    expected: { ...to("/uk/only", "uk"), then: page("uk") },
  },
  {
    why: "reselection cookie (4): a direct visit to /en/about with a de cookie keeps de (the page has no German URL)",
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false } } },
    request: { path: "/en/about", cookies: DE },
    expected: page("en"),
  },
  {
    why: "reselection cookie (6): /en/contact with a de cookie, the page has a German URL: records en as before",
    kind: "document",
    settings: {
      localePrefix: "always",
      pathnames: { "/about": { de: false }, "/contact": { de: "/kontakt" } },
    },
    request: { path: "/en/contact", cookies: DE },
    expected: page("en", "en"),
  },
  {
    why: "reselection cookie, same-page switch: cookie de, /about off in de, on /en/about a link to /uk/pro-nas (the same page in uk) records uk",
    kind: "client",
    from: "/en/about",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false, uk: "/pro-nas" } } },
    request: { path: "/uk/pro-nas", cookies: DE },
    expected: page("uk", "uk"),
  },
  {
    why: "reselection cookie, the same link from another page: cookie de, on /en a link to /uk/pro-nas keeps de",
    kind: "client",
    from: "/en",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false, uk: "/pro-nas" } } },
    request: { path: "/uk/pro-nas", cookies: DE },
    expected: page("uk"),
  },
  {
    why: "reselection cookie (7): /en/about without a cookie records en",
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false } } },
    request: { path: "/en/about" },
    expected: page("en", "en"),
  },
  // C1 review N10: the rows the first round left out.
  {
    why: "5.3: the app's own detectLocale names a locale the page is switched off in: 404, no reselection",
    kind: "document",
    detectLocale: "de",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "/about", cookies: EN },
    expected: notFound("de"),
    differs: {
      nuxt: "next only: detectLocale is a function of createMiddleware; Nuxt has no such option",
    },
  },
  {
    why: "5.3: /de/admin for a page outside i18n under never: 404",
    kind: "document",
    settings: { localePrefix: "never", pathnames: { "/admin": false } },
    request: { path: "/de/admin", cookies: DE },
    expected: notFound("de"),
  },
  {
    why: "5.3: /de/admin for a page outside i18n under always: 404",
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/admin": false } },
    request: { path: "/de/admin", cookies: DE },
    expected: notFound("de"),
  },
  {
    why: "5.3: a request naming an identity whose canonical owner is outside i18n: ONE redirect to that page's URL, no locale, no cookie",
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/c/[x]": { en: "/k/[x]" }, "/c/admin": false } },
    request: { path: "/k/admin", cookies: DE },
    expected: { ...BYPASS, status: 307, location: "/c/admin", then: BYPASS },
  },
  {
    why: '5.3: /about with the default locale switched off, as-needed + "root", a de cookie: the unprefixed URL is the default\'s, 404',
    kind: "document",
    settings: { ...AS_NEEDED, pathnames: { "/about": { en: false } } },
    request: { path: "/about", cookies: DE },
    expected: notFound("en"),
  },
  {
    why: "5.3 (the inert link, prefetch): the link to a locale where the page is switched off is never prefetched",
    kind: "switch",
    switchBy: "prefetch",
    from: "/fr/a-propos",
    switchTo: "de",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "", cookies: { [DEFAULT_COOKIE]: "fr" } },
    expected: page("fr"),
  },
  {
    why: '5.3 (the inert link, push/replace): router.push(href, { locale: "de" }) does nothing and writes no cookie',
    kind: "switch",
    switchBy: "push",
    from: "/fr/a-propos",
    switchTo: "de",
    settings: { ...AS_NEEDED, pathnames: ABOUT_OFF_DE },
    request: { path: "", cookies: { [DEFAULT_COOKIE]: "fr" } },
    expected: page("fr"),
  },
  {
    why: "5.3 (S1): a named switch on a page outside i18n is inert: the page is in no locale",
    kind: "switch",
    from: "/admin",
    switchTo: "de",
    settings: { ...AS_NEEDED, pathnames: { "/admin": false } },
    request: { path: "", cookies: EN },
    expected: BYPASS,
  },
  // X1 (the Nuxt lot's review): a reselection matches Accept-Language against the locales the
  // page has, so one switched-off locale skips that locale, not the whole header.
  {
    why: '5.3 reselection (X1): { en: false } with Accept-Language "en,de;q=0.5" selects de, not a 404',
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/only": { en: false } } },
    request: { path: "/only", headers: { "accept-language": "en,de;q=0.5" } },
    expected: { ...to("/de/only", "de"), then: page("de", "de") },
  },
  {
    why: '5.3 reselection (X1): { de: false } with Accept-Language "de,uk;q=0.5" selects uk, not en',
    kind: "document",
    settings: { localePrefix: "always", pathnames: { "/only": { de: false } } },
    request: { path: "/only", headers: { "accept-language": "de,uk;q=0.5" } },
    expected: { ...to("/uk/only", "uk"), then: page("uk", "uk") },
  },
  // Lot D2, 5.7: `trailingSlash` shapes every Location; a slash alone never redirects. Each
  // row answers differently once the policy (or its root or dot rule) is taken out.
  {
    why: "5.7: /de/about under trailingSlash true redirects to the slug with the slash",
    kind: "document",
    settings: { ...LITERAL, trailingSlash: true },
    request: { path: "/de/about", cookies: DE },
    expected: { ...to("/de/ueber-uns/", "de"), then: page("de") },
  },
  {
    why: "5.7: /de/about/ under trailingSlash false redirects to the slug without it",
    kind: "document",
    settings: { ...LITERAL, trailingSlash: false },
    request: { path: "/de/about/", cookies: DE },
    expected: { ...to("/de/ueber-uns", "de"), then: page("de") },
  },
  {
    why: "5.7: /de/about/ with trailingSlash unset keeps the slash as written",
    kind: "document",
    settings: LITERAL,
    request: { path: "/de/about/", cookies: DE },
    expected: { ...to("/de/ueber-uns/", "de"), then: page("de") },
  },
  {
    why: "5.7: /DE/ueber-uns under trailingSlash true: one redirect for the case, the slash added",
    kind: "document",
    settings: { ...LITERAL, trailingSlash: true },
    request: { path: "/DE/ueber-uns", cookies: DE },
    expected: { ...to("/de/ueber-uns/", "de"), then: page("de") },
  },
  {
    why: "5.7: the dot rule under trailingSlash true: a slug with a dot gets no slash, and is answered with no hop",
    kind: "document",
    settings: { ...AS_NEEDED, trailingSlash: true, pathnames: DOTTED },
    request: { path: "/de/files/report.pdf", cookies: DE },
    expected: { ...to("/de/dateien/bericht.pdf", "de"), then: page("de") },
  },
  {
    why: "5.7: / with a de cookie under trailingSlash false: the prefixed root without a slash",
    kind: "document",
    settings: { ...AS_NEEDED, trailingSlash: false },
    request: { path: "/", cookies: DE },
    expected: { ...to("/de", "de"), then: page("de") },
  },
  {
    why: "5.7: / with a de cookie under trailingSlash true redirects to /de/",
    kind: "document",
    settings: { ...AS_NEEDED, trailingSlash: true },
    request: { path: "/", cookies: DE },
    expected: { ...to("/de/", "de"), then: page("de") },
  },
  {
    why: "5.7: /en/about under trailingSlash true: one redirect to /about/, the cookie en",
    kind: "document",
    settings: { ...LITERAL, trailingSlash: true },
    request: { path: "/en/about" },
    expected: { ...to("/about/", "en", "en"), then: page("en") },
  },
  // Lot D2, 5.9: `redirectStatusCode` only where the locale is the path's and no cookie is
  // written; every other class 307. The 301 and the 308 row of one request answer
  // differently, so the key changes an answer of the matrix.
  ...([301, 302, 303, 308] as const).map((code): ResponseCase => ({
    why: `5.9 (a pathname redirect, the locale from the prefix, no cookie written): ${code}`,
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: code },
    request: { path: "/de/a-propos", cookies: DE },
    expected: { ...to("/de/ueber-uns", "de"), status: code, then: page("de") },
  })),
  {
    why: "5.9 S2 (a pathname redirect that keeps the prefix, another cookie): 308, the redirect writes no cookie; its target does",
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/de/a-propos", cookies: EN },
    expected: { ...to("/de/ueber-uns", "de"), status: 308, then: page("de", "de") },
  },
  {
    why: "5.9 S2 (the same without a cookie: curl, a crawler, a first visit): 308, then the target writes de",
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/de/a-propos" },
    expected: { ...to("/de/ueber-uns", "de"), status: 308, then: page("de", "de") },
  },
  {
    why: "5.9 (a pathname redirect a client-router fetch makes: no cookie written): 308",
    kind: "fetch",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/de/a-propos", cookies: EN },
    expected: { ...to("/de/ueber-uns", "de"), status: 308 },
  },
  {
    why: "5.9 (the implied default of an unprefixed path, row 3 of the pathnames table): 308",
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/a-propos", cookies: DE },
    expected: { ...to("/about", "en"), status: 308, then: page("en") },
  },
  {
    why: '5.9 (row 3 under "all": the locale from the cookie, not the path): 307',
    kind: "document",
    settings: { ...LITERAL, localeDetection: ALL, redirectStatusCode: 308 },
    request: { path: "/a-propos", cookies: DE },
    expected: { ...to("/de/ueber-uns", "de"), then: page("de") },
  },
  {
    why: "5.9 (the prefix added under always, the locale from the cookie): 307",
    kind: "document",
    settings: { localePrefix: "always", redirectStatusCode: 308 },
    request: { path: "/about", cookies: DE },
    expected: { ...to("/de/about", "de"), then: page("de") },
  },
  {
    why: "5.9 (the query names the locale): 307",
    kind: "document",
    settings: {
      ...AS_NEEDED,
      localeDetection: { order: ["query", "cookie"], queryParam: "lang" },
      redirectStatusCode: 308,
    },
    request: { path: "/about", query: { lang: "de" }, cookies: DE },
    expected: { ...to("/de/about?lang=de", "de"), then: page("de") },
  },
  {
    why: "5.9 (the default's prefix dropped under as-needed, no cookie written this time): 307, the named switch's redirect",
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/en/about", cookies: EN },
    expected: { ...to("/about", "en"), then: page("en") },
  },
  {
    why: "5.9: after a 308 on a path-locale redirect the named switch still works: /en/about from /de/ueber-uns is 307 and writes en",
    kind: "switch",
    from: "/de/ueber-uns",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/en/about", cookies: DE },
    expected: { ...to("/about", "en", "en"), then: page("en") },
  },
  {
    why: "5.9 (the app's own detectLocale chose the locale): 307",
    kind: "document",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/de/a-propos", cookies: DE },
    detectLocale: "de",
    expected: { ...to("/de/ueber-uns", "de"), then: page("de") },
    differs: {
      nuxt: "next only: detectLocale is a function of createMiddleware; Nuxt has no such option",
    },
  },
  {
    why: "5.9 (the default's prefix dropped on a client-router fetch, no cookie written): 307",
    kind: "fetch",
    settings: { ...LITERAL, redirectStatusCode: 308 },
    request: { path: "/en/about", cookies: DE },
    expected: to("/about", "en"),
  },
  {
    why: "5.9 (the default's prefix dropped onto a path that starts with a locale code, /en/de/about): 307, decided by the mode, not by reading the target",
    kind: "document",
    settings: { ...AS_NEEDED, redirectStatusCode: 308 },
    request: { path: "/en/de/about", cookies: EN },
    expected: to("/de/about", "en"),
  },
  {
    why: "5.9 (a prefix dropped under never): 307",
    kind: "document",
    settings: { localePrefix: "never", redirectStatusCode: 308 },
    request: { path: "/de/about", cookies: DE },
    expected: { ...to("/about", "de"), then: page("de") },
  },
  {
    why: "5.9 (the redirect to a page outside i18n, the implied default): 308",
    kind: "document",
    settings: { ...OUTSIDE_OWNER, redirectStatusCode: 308 },
    request: { path: "/nachrichten/sale", cookies: DE },
    expected: { status: 308, location: "/news/sale", locale: null, cookie: null },
  },
  {
    why: '5.9 (the redirect to a page outside i18n under "all", the locale from the cookie): 307',
    kind: "document",
    settings: { ...OUTSIDE_OWNER, localeDetection: ALL, redirectStatusCode: 308 },
    request: { path: "/neu/sale", cookies: DE },
    expected: { status: 307, location: "/news/sale", locale: null, cookie: null },
  },
  {
    why: "5.9 (a reselection, 5.3: the cookie's locale is off for the page): 307",
    kind: "document",
    settings: {
      ...AS_NEEDED,
      pathnames: ABOUT_OFF_DE,
      localeDetection: ALL,
      redirectStatusCode: 308,
    },
    request: { path: "/a-propos", cookies: DE },
    expected: { ...to("/about", "en"), then: page("en") },
  },
  ...D1_ROWS(),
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
  "localeDetection.resolveAcceptLanguage":
    "a function, not data a row can carry: pinned by accept-language-parity.test.ts in both packages",
};

/** A row's settings as dotted paths (`localeDetection.order`), objects flattened. */
function settingPaths(settings: object, prefix = ""): Map<string, string> {
  const paths = new Map<string, string>();
  for (const [key, value] of Object.entries(settings)) {
    const path = prefix + key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const inner = settingPaths(value, `${path}.`);
      if (inner.size === 0) paths.set(path, "{}");
      for (const [p, v] of inner) paths.set(p, v);
    } else paths.set(path, JSON.stringify(value));
  }
  return paths;
}

/**
 * Every key (a top-level name or a dotted path such as `localeDetection.redirectOn`) that
 * CHANGES an answer of this matrix: two rows with the same request and kind whose settings
 * differ in that key (among others) answer differently. A key that a row merely sets does
 * not count. A top-level name counts when one of its paths does.
 */
export function keysThatChangeARow(): Set<string> {
  type Row = { settings: object; request: PolicyRequest; kind?: string; answer: unknown };
  const rows: Row[] = [
    ...DETECTION_PRECEDENCE_CASES.map((r) => ({ ...r, answer: r.expected })),
    ...COOKIE_CONTROL_CASES.map((r) => ({ ...r, answer: [r.expected, r.locale, r.dev] })),
    ...RESPONSE_CASES.map((r) => ({ ...r, answer: r.expected })),
  ];
  const keys = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (a.kind !== b.kind || JSON.stringify(a.request) !== JSON.stringify(b.request)) continue;
      if (JSON.stringify(a.answer) === JSON.stringify(b.answer)) continue;
      const pa = settingPaths(a.settings);
      const pb = settingPaths(b.settings);
      for (const path of new Set([...pa.keys(), ...pb.keys()])) {
        if (pa.get(path) === pb.get(path)) continue;
        keys.add(path);
        keys.add(path.split(".")[0]!);
      }
    }
  }
  return keys;
}
