import { selectLocale, type LocaleVia } from "../_vendor/locale-routing";
import { resolveAcceptLanguage as builtInAcceptLanguage } from "./resolve-locale";
import type { RoutingData, ResolveAcceptLanguage } from "../../types";

type Config = RoutingData;

export interface DetectInput {
  /** The target's pathname; `undefined` for a request that is not a page (a Nitro route). */
  pathname?: string;
  query?: Record<string, unknown>;
  /** The locale cookie's value. */
  cookie?: string | null;
  /** A request header (lower case); absent in the browser. */
  header?: (name: string) => string | undefined;
  /**
   * Under `never` with `comvi.pathnames`: the one locale whose record the locale-free path is
   * (the core's `slugLocale`), a candidate just before Accept-Language.
   */
  slug?: string;
  /** A candidate that fails is skipped: the ONE reselection for a page switched off. */
  ok?: (locale: string) => boolean;
  /** the locales the host serves and its default (`comvi.domains`); absent: all. */
  scope?: { defaultLocale: string; locales: readonly string[] };
  /**
   * In the browser, Back or Forward to this URL: an unprefixed URL is then the default
   * locale's own (`implied`), `/` included (the core's `selectLocale`).
   */
  traversal?: boolean;
}

export interface Detected {
  /** A supported locale. */
  locale: string;
  /**
   * The default locale an unprefixed non-root path names under `as-needed` with
   * `redirectOn: "root"` (any unprefixed path in a traversal): such a response writes no cookie.
   */
  implied: boolean;
  /** How it was chosen: only a `detected`, `implied` or `default` locale is reselected. */
  via: LocaleVia;
}

/**
 * The ONE locale resolver, the shared `selectLocale` (the same
 * steps as `@comvi/next`'s middleware): the URL path prefix, then `localeDetection.order`
 * (default: the query parameter, the cookie, the Accept-Language header) read in one pass,
 * then the default locale an unprefixed path names, then `defaultLocale`. Used by the
 * plugin on the server (before the instance exists), the route middleware, and
 * `useTranslation(event)`.
 */
export function detectLocale(
  config: Config,
  input: DetectInput,
  customAcceptLanguage?: ResolveAcceptLanguage,
): Detected {
  const { locales, defaultLocale, localeDetection } = config;
  const { pathname, query = {}, cookie, header, slug, ok, scope, traversal } = input;
  const accept = (candidate: unknown): string | undefined =>
    typeof candidate === "string" && locales.includes(candidate) ? candidate : undefined;
  const queryParam = localeDetection ? localeDetection.queryParam : undefined;
  const headerName = localeDetection ? localeDetection.headerName : undefined;

  const { locale, via } = selectLocale(
    config,
    pathname,
    // `candidates`: the locales a reselection may still choose (the core's
    // `selectLocale`); a source is read against them, so a disabled locale is skipped and the
    // header's next one is taken.
    (source, candidates = locales) => {
      if (source === "query") {
        const raw = queryParam ? query[queryParam] : undefined;
        return accept(Array.isArray(raw) ? raw[0] : raw);
      }
      if (source === "cookie") return accept(cookie);
      // The browser has no request header: the matcher stays out of its bundle.
      if (import.meta.client || !header) return undefined;
      if (source === "header")
        return headerName ? accept(header(headerName.toLowerCase())) : undefined;
      if (source !== "accept-language") return undefined;
      // The matcher's answer is taken as-is, as in `@comvi/next`: one outside `locales`
      // ends detection and falls back to the default locale.
      const value = header("accept-language");
      return value
        ? (customAcceptLanguage ?? builtInAcceptLanguage)(value, candidates, defaultLocale)
        : undefined;
    },
    slug,
    ok || scope || traversal ? { ok, scope, traversal } : undefined,
  );
  return { locale, implied: via === "implied", via };
}
