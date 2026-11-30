import { NextRequest, NextResponse } from "next/server";
import {
  checkRoutingOptions,
  encodePath,
  MIDDLEWARE_KEYS,
  extractLocaleFromPath,
  normalizeRoutingOptions,
  resolveAcceptLanguage,
  validatePathnames,
} from "@comvi/locale-routing";
import type { MiddlewareConfig, LocaleDetectionSource } from "./types";
import { createGetPathname } from "../routing/defineRouting";
import type { RoutingConfig } from "../routing/types";
import { getCanonicalPathname, getSlugLocale, stripLocalePrefix } from "../routing/utils";

// Passes the resolved locale to Server Components.
const LOCALE_HEADER = "x-comvi-locale";

/**
 * Creates i18n middleware for Next.js: the handler of Next 16's `proxy.ts`
 * (import it from `@comvi/next/proxy`) and of Next 15's `middleware.ts` (from
 * `@comvi/next/middleware`). Both subpaths export this same function.
 *
 * @example
 * ```typescript
 * // proxy.ts (Next.js 16)
 * import { createMiddleware } from '@comvi/next/proxy';
 * import { routing } from './i18n/routing';
 *
 * export default createMiddleware(routing);
 * ```
 *
 * @example
 * ```typescript
 * // middleware.ts (Next.js 15) - Basic usage
 * import { createMiddleware } from '@comvi/next/middleware';
 * import { routing } from './i18n/routing';
 *
 * export default createMiddleware(routing);
 * ```
 *
 * @example
 * ```typescript
 * // middleware.ts - Custom detection order
 * export default createMiddleware({
 *   ...routing,
 *   localeCookie: 'MY_LOCALE',
 *   localeDetection: {
 *     order: ['header', 'cookie', 'accept-language'],
 *     headerName: 'x-user-locale',
 *   },
 * });
 * ```
 */
export function createMiddleware(config: MiddlewareConfig) {
  // Names, shapes and defaults come from the one schema `@comvi/nuxt` uses too;
  // what that schema does not have is an error here, in every build.
  checkRoutingOptions(config, MIDDLEWARE_KEYS, "@comvi/next");
  const {
    locales,
    defaultLocale,
    localePrefix,
    localeCookie: cookie,
    localeDetection: detection,
  } = normalizeRoutingOptions(config);
  const { detectLocale: customDetector } = config;
  validatePathnames(config.pathnames, locales, "@comvi/next");

  const detectionOrder = detection ? detection.order : [];
  const isDev = process.env.NODE_ENV === "development";
  const headerName = detection ? detection.headerName : undefined;
  const queryParam = detection ? detection.queryParam : undefined;
  // The shared matcher from the workspace locale-routing package, which
  // `@comvi/nuxt` vendors the same source of. Its rules are documented there,
  // once, for both frameworks — see `docs/design/next-nuxt-parity.md`.
  const resolveHeader =
    (detection ? detection.resolveAcceptLanguage : undefined) ?? resolveAcceptLanguage;
  const routing = {
    locales,
    defaultLocale,
    localePrefix,
    localeCookie: cookie,
    pathnames: config.pathnames ?? {},
  } satisfies Required<RoutingConfig>;
  const getPathname = createGetPathname(routing);

  return function middleware(request: NextRequest): NextResponse {
    // Duplicate slashes are not a route: `//de/about` is the same request as
    // `/de/about` to every router. `stripLocalePrefix` refuses to strip a
    // prefix that is not at the very start of the path (deliberately — it
    // never rewrites interior bytes), so without collapsing them here the
    // locale prefix stayed in the canonical path and a second one was applied
    // on the way out: `//de/about` redirected to `/de//de/about`. Next's own
    // normalization catches these before middleware in the default config;
    // this keeps the answer right when `skipTrailingSlashRedirect` is on.
    const rawPathname = request.nextUrl.pathname;
    const pathname = rawPathname.includes("//") ? rawPathname.replace(/\/{2,}/g, "/") : rawPathname;

    if (shouldSkipPath(pathname)) {
      return NextResponse.next();
    }

    const pathLocale = extractLocaleFromPath(pathname, locales);
    // Under `never`, a localized slug that belongs to one locale names it. It
    // ranks just before `accept-language` (last when that is not in `order`),
    // so a saved choice in the cookie still wins over it.
    const slugLocale =
      localePrefix === "never" && !pathLocale ? getSlugLocale(pathname, routing) : undefined;

    // Precedence: custom detector, then a locale prefix in the path, then the
    // configured sources in order with the slug in its place, then `defaultLocale`.
    let detectedLocale: string | undefined;

    if (customDetector) {
      detectedLocale = customDetector(request);
    }

    if (!detectedLocale && pathLocale) {
      detectedLocale = pathLocale;
    }

    if (!detectedLocale) {
      for (const source of detectionOrder) {
        const detected =
          source === "accept-language" && slugLocale
            ? slugLocale
            : detectFromSource(
                request,
                source,
                locales,
                defaultLocale,
                cookie ? cookie.name : undefined,
                headerName,
                queryParam,
                resolveHeader,
              );
        if (detected) {
          detectedLocale = detected;
          break;
        }
      }
      if (!detectedLocale) detectedLocale = slugLocale;
    }

    const locale =
      detectedLocale && locales.includes(detectedLocale) ? detectedLocale : defaultLocale;

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(LOCALE_HEADER, locale);
    const canonicalPathname = getCanonicalPathname(
      stripLocalePrefix(pathname, locales),
      routing,
      locale,
    );

    const publicPathname = getPathname({ locale, href: canonicalPathname });
    let response: NextResponse;

    // Both comparisons ignore a single trailing slash. Whether a URL keeps one
    // is Next's `trailingSlash` decision, not ours, and comparing literally
    // made `/de/` redirect to ITSELF forever: the public path is `/de`, but
    // `nextUrl.clone()` re-serializes it with the slash the request carried,
    // so the two strings never converged.
    // Both sides in the one encoded form of routing contract 2.3: `%c3%bc` and
    // `%C3%BC` are the same path, and so are `a&b` and `a%26b`.
    const isRedirect =
      withoutTrailingSlash(encodePath(pathname)) !==
      withoutTrailingSlash(encodePath(publicPathname));
    if (isRedirect) {
      const url = request.nextUrl.clone();
      url.pathname = publicPathname;
      response = NextResponse.redirect(url);
    } else {
      const internalPathname = getInternalPathname(locale, canonicalPathname);
      const middlewareInit = { request: { headers: requestHeaders } };
      if (withoutTrailingSlash(pathname) === withoutTrailingSlash(internalPathname)) {
        response = NextResponse.next(middlewareInit);
      } else {
        const url = request.nextUrl.clone();
        url.pathname = internalPathname;
        response = NextResponse.rewrite(url, middlewareInit);
      }
    }

    response.headers.set(LOCALE_HEADER, locale);

    // The cookie is the record of the user's choice, so it follows the pages
    // the browser LOADS, not the fetches Next's client router makes in the
    // background: it prefetches a page's links, and Next 16 re-prefetches the
    // links of the page being left after a navigation, which moved the cookie
    // back to the locale just switched away from. Next removes its own
    // prefetch header before middleware runs, so `Sec-Fetch-Dest` is the
    // signal; a request without it (a non-browser client) counts as a load.
    // A client-side switch records itself in the browser: `localeSwitch.ts`.
    //
    // One fetch still writes: a redirect away from a URL that names its locale
    // leads to a URL that names none, and the cookie is all that tells the
    // redirected request which locale that was.
    const fetchDest = request.headers.get("sec-fetch-dest");
    const recordsChoice =
      fetchDest === null || fetchDest === "document" || (isRedirect && pathLocale !== undefined);

    if (cookie && recordsChoice && request.cookies.get(cookie.name)?.value !== locale) {
      response.cookies.set(cookie.name, locale, {
        path: "/",
        maxAge: cookie.maxAge,
        sameSite: cookie.sameSite,
        // Secure in production, disabled in dev so localhost HTTP works
        secure: isDev ? false : cookie.secure,
        ...(cookie.domain === undefined ? {} : { domain: cookie.domain }),
      });
    }

    return response;
  };
}

function detectFromSource(
  request: NextRequest,
  source: LocaleDetectionSource,
  locales: readonly string[],
  defaultLocale: string,
  cookieName: string | undefined,
  headerName: string | undefined,
  queryParam: string | undefined,
  resolveHeader: (
    header: string,
    locales: readonly string[],
    defaultLocale: string,
  ) => string | undefined,
): string | undefined {
  switch (source) {
    case "query": {
      if (!queryParam) return undefined;
      const queryValue = request.nextUrl.searchParams.get(queryParam);
      if (queryValue && locales.includes(queryValue)) {
        return queryValue;
      }
      return undefined;
    }
    case "cookie": {
      if (!cookieName) return undefined;
      const cookieValue = request.cookies.get(cookieName)?.value;
      if (cookieValue && locales.includes(cookieValue)) {
        return cookieValue;
      }
      return undefined;
    }
    case "header": {
      if (!headerName) return undefined;
      const headerValue = request.headers.get(headerName);
      if (headerValue && locales.includes(headerValue)) {
        return headerValue;
      }
      return undefined;
    }
    case "accept-language": {
      const acceptLanguage = request.headers.get("accept-language");
      if (!acceptLanguage) return undefined;
      return resolveHeader(acceptLanguage, locales, defaultLocale);
    }
    default:
      return undefined;
  }
}

/**
 * Static asset filtering is expected to be handled by Next.js matcher config.
 */
function shouldSkipPath(pathname: string): boolean {
  const isApiPath = pathname === "/api" || pathname.startsWith("/api/");
  return pathname.startsWith("/_next") || isApiPath;
}

/** Drop a single trailing slash; the root path keeps its only slash. */
function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function getInternalPathname(locale: string, canonicalPathname: string): string {
  return canonicalPathname === "/" ? `/${locale}` : `/${locale}${canonicalPathname}`;
}
