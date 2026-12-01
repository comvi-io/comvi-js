import type { NextRequest } from "next/server";
import type { RoutingConfig } from "../routing/types";

/**
 * A detection source. A locale prefix in the URL path is always consulted first
 * and is not one of these; under `localePrefix: "never"` a localized slug of one
 * locale ranks just before `accept-language`. `query` reads `queryParam`,
 * `header` reads `headerName`; each is inert until its name is set.
 */
export type LocaleDetectionSource = "query" | "cookie" | "header" | "accept-language";

/**
 * Function type for custom Accept-Language resolution.
 *
 * @example Using @formatjs/intl-localematcher (recommended for production)
 * ```typescript
 * import Negotiator from 'negotiator';
 * import { match } from '@formatjs/intl-localematcher';
 *
 * const resolveAcceptLanguage = (header, locales, defaultLocale) => {
 *   try {
 *     const languages = new Negotiator({
 *       headers: { 'accept-language': header }
 *     }).languages();
 *     return match(languages, [...locales], defaultLocale);
 *   } catch {
 *     return undefined;
 *   }
 * };
 * ```
 */
export type ResolveAcceptLanguage = (
  acceptLanguage: string,
  locales: readonly string[],
  defaultLocale: string,
) => string | undefined;

/**
 * The locale cookie's attributes. The same object, with the same defaults (the name
 * `comvi_locale` included), is `@comvi/nuxt`'s `localeCookie`.
 */
export interface LocaleCookieOptions {
  /** @default 'comvi_locale' */
  name?: string;
  /**
   * Lifetime in seconds.
   * @default 31536000 (one year)
   */
  maxAge?: number;
  /**
   * Set the Secure flag, so the cookie is only sent over HTTPS. Always off in
   * development (`NODE_ENV=development`), so localhost over HTTP keeps it.
   * @default true
   */
  secure?: boolean;
  /** @default 'lax' */
  sameSite?: "lax" | "strict" | "none";
  /** Send the cookie to this domain and its subdomains. Unset: the host only. */
  domain?: string;
}

/**
 * Where the locale preference is persisted: `false` writes and reads no cookie,
 * a string is the cookie name, an object sets its attributes.
 */
export type LocaleCookieConfig = false | string | LocaleCookieOptions;

/** How the middleware finds the locale of a URL without a prefix: the sources, their order and where it acts. */
export interface LocaleDetectionConfig {
  /**
   * Detection order. A locale prefix in the URL path is always checked first;
   * under `localePrefix: "never"` a localized slug of one locale takes the place
   * just before `accept-language` (the end when it is absent). `query` and
   * `header` do nothing until `queryParam` and `headerName` are set.
   * @default ['query', 'cookie', 'accept-language']
   */
  order?: LocaleDetectionSource[];

  /**
   * Under `localePrefix: "as-needed"`, where detection acts. `"root"`: on `/` only; any
   * other path without a prefix is the default locale's URL and shows it, and its
   * response writes no cookie (an opened link is not a choice of language). `"all"`: on
   * every path without a prefix, which redirects `/about` to `/de/about` for a `de`
   * cookie. A `query` source in `order` acts on every path either way. A prefix in the
   * path always wins over the cookie and the headers. Accepted and without effect under
   * `always` and `never`.
   * @default 'root'
   */
  redirectOn?: "root" | "all";

  /**
   * Query parameter to read an explicit locale from (`"lang"` reads `?lang=de`).
   * Values outside `locales` are ignored.
   * @default undefined (not checked)
   */
  queryParam?: string;

  /**
   * Custom header name to read locale from
   * Useful when you have a proxy that sets locale header
   * @default undefined (not checked unless in order)
   */
  headerName?: string;

  /**
   * The built-in default is a simple parser that handles common cases. For
   * production apps with diverse locales (especially CJK), consider
   * @formatjs/intl-localematcher for RFC-compliant matching.
   *
   * @default Built-in simple parser
   */
  resolveAcceptLanguage?: ResolveAcceptLanguage;
}

/** What `createMiddleware` takes: the routing (from `defineRouting`) plus the options only the middleware reads. */
export interface MiddlewareConfig extends RoutingConfig {
  /**
   * Custom locale detection logic (optional)
   * If provided, this function is called first to detect locale
   * Return undefined to fall back to default detection
   */
  detectLocale?: (request: NextRequest) => string | undefined;

  /**
   * Where the locale comes from after the URL path. `false` turns detection
   * off: the path decides (a locale prefix, or under `never` a slug of one
   * locale), otherwise `defaultLocale`.
   */
  localeDetection?: false | LocaleDetectionConfig;

  /**
   * The status of the middleware's redirects where the locale comes from the URL path (its
   * prefix, or the default an unprefixed path names) and the response writes no cookie: a
   * misspelt or canonical slug to the localized one (`/de/about` to `/de/ueber-uns`). Every
   * other redirect is 307: a locale chosen by the cookie, a header, the query or
   * `detectLocale` (`/about` to `/de/about`), and the redirect from a prefix the public URL
   * drops (`/en/about` to `/about`, a named switch). A cached permanent redirect there would
   * stick to one language.
   * @default 307
   */
  redirectStatusCode?: 301 | 302 | 303 | 307 | 308;

  /**
   * With `domains`, read the host from the first value of `X-Forwarded-Host` instead of `Host`.
   * Only behind a proxy that sets it (and drops a client's own): otherwise a client chooses
   * which domain's locales and redirects it gets. An empty first value is `Host`.
   * @default false
   */
  trustForwardedHost?: boolean;
}
