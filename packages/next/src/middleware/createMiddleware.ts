import { NextRequest, NextResponse } from "next/server";
import {
  canonicalOf,
  checkLocalePrefixes,
  checkRequiredRouting,
  checkRoutingOptions,
  checkUse,
  compilePathnames,
  customLocale,
  domainRedirectUrl,
  encodePath,
  finishUrl,
  MIDDLEWARE_KEYS,
  extractLocaleFromPath,
  normalizeRoutingOptions,
  hasUrl,
  incomingOp,
  pathOf,
  prefixAt,
  recordsLocale,
  redirectStatus,
  resolveAcceptLanguage,
  resolvePath,
  routingPlugins,
  selectLocale,
  setQueryParamInSuffix,
  slugLocale,
  stripLocalePrefix,
  validatePathnames,
  type LocaleVia,
  type PathnamesMap,
  type PluginRouting,
  type RoutingPlugin,
} from "@comvi/locale-routing";
import type { MiddlewareConfig, LocaleDetectionSource } from "./types";
import { checkReserved } from "../routing/reserved";
import { DOMAIN_HEADER, helperProtocol } from "../routing/headers";

declare const __DEV__: boolean;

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
 *
 * // files, `/api` and Next's own paths stay out of it (without a matcher they answer 404)
 * export const config = { matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"] };
 * ```
 *
 * @example
 * ```typescript
 * // middleware.ts (Next.js 15) - Basic usage
 * import { createMiddleware } from '@comvi/next/middleware';
 * import { routing } from './i18n/routing';
 *
 * export default createMiddleware(routing);
 *
 * // files, `/api` and Next's own paths stay out of it (without a matcher they answer 404)
 * export const config = { matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"] };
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
  // Names, shapes and defaults come from the one schema `@comvi/nuxt` uses too. What
  // that schema does not have is an error here in the development build only, which
  // keeps it from running at production runtime; the guarantee is `defineRouting` on the
  // server, which checks during `next build` (an app's routing module from `defineRouting`
  // carries that check into this bundle, where it never runs). Options only this function
  // sees (`localeDetection.*`, `detectLocale`, `use`) and a config passed here without
  // `defineRouting` are therefore checked in development only: in production such an
  // invalid map may throw here, throw on a request, or route to the wrong page.
  if (__DEV__) {
    checkRequiredRouting(config, "@comvi/next");
    checkRoutingOptions(config, MIDDLEWARE_KEYS, "@comvi/next");
  }
  const {
    locales,
    defaultLocale,
    localePrefix,
    localeCookie: cookie,
    localeDetection: detection,
    localePrefixes,
  } = normalizeRoutingOptions(config as Parameters<typeof normalizeRoutingOptions>[0]);
  const { detectLocale: customDetector } = config;
  // Compiled once per map object (the core caches it); no map, nothing compiled.
  const compiled = compilePathnames(config.pathnames as PathnamesMap | undefined, false);
  // The policy is the core's (`finishUrl`); unset, the slash as written.
  const { trailingSlash, redirectStatusCode } = config;
  // Every public URL writes the locale's PREFIX (`finishUrl` reads `localePrefixes`); the
  // internal rewrite segment, the cookie and the locale header keep the CODE.
  const routing = { defaultLocale, localePrefix, locales, trailingSlash, localePrefixes };
  // The plugins of `use` (the routing's `domains`, this function's own
  // `alternateLinks`), set up once; an app without them imports none of their code.
  const use = config.use as readonly RoutingPlugin[] | undefined;
  if (__DEV__) checkUse(config as never, use, "@comvi/next", "middleware");
  // In every build: `domains` data without its plugin in the middleware's `use`
  // (a forgotten `...routing.use`) would serve production without the domains.
  else if (
    config.domains &&
    config.domains.length &&
    !(use || []).some((p) => p.name === "domains")
  )
    throw Object.assign(new Error("[@comvi/next] `domains` (use_missing)."), {
      code: "use_missing",
    });
  // In every build too: `alternateLinks` with no usable origin and no `domains` would send no
  // header at all (it never builds one on a request's host); a misconfiguration, made loud.
  else if (
    !(config.domains && config.domains.length) &&
    (use || []).some((p) => p.name === "alternateLinks" && !(p as { origin?: string }).origin)
  )
    throw Object.assign(new Error("[@comvi/next] `alternateLinks({ origin })` (link_origin)."), {
      code: "link_origin",
    });
  const plugins = routingPlugins(
    use,
    {
      ...routing,
      domains: config.domains,
      trustForwardedHost: config.trustForwardedHost,
      use,
    } as PluginRouting,
    compiled,
  );
  const unprefixed = plugins.unprefixed;
  if (__DEV__) {
    checkLocalePrefixes(config.localePrefixes, locales, "@comvi/next");
    checkReserved(config);
    validatePathnames(config.pathnames, locales, "@comvi/next", {
      emptyRest: false,
      unprefixed,
      prefixes: localePrefixes,
      domains: config.domains,
      defaultLocale,
    });
  }

  const isDev = process.env.NODE_ENV === "development";
  const headerName = detection ? detection.headerName : undefined;
  const queryParam = detection ? detection.queryParam : undefined;
  // The shared matcher from the workspace locale-routing package, which
  // `@comvi/nuxt` vendors the same source of. Its rules are documented there,
  // once, for both frameworks — see `docs/design/next-nuxt-parity.md`.
  const resolveHeader =
    (detection ? detection.resolveAcceptLanguage : undefined) ?? resolveAcceptLanguage;
  /**
   * A redirect's URL: `pathname` (generated, no base path) and `search` on the request's
   * origin and base path. Without `trailingSlash` it is Next's own URL object, which keeps the
   * slash the request carried; with it, a plain URL, so the slash is the
   * policy's (Next's URL object would put back the request's).
   */
  const locationOf = (request: NextRequest, pathname: string, search: string): URL | string => {
    if (trailingSlash === undefined) {
      const url = request.nextUrl.clone();
      url.pathname = pathname;
      url.search = search;
      return url;
    }
    return new URL(request.nextUrl.basePath + pathname + search, request.url);
  };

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
      return NextResponse.next(forward(request));
    }

    const pathLocale = extractLocaleFromPath(pathname, locales, localePrefixes);

    // The host's scope (its locales, default and mode) and the destination of
    // every URL of this request, from the plugins; without `domains`, nothing.
    const info = {
      header: (name: string) => request.headers.get(name),
      // https; http: in development: one rule with the server helpers and the provider
      protocol: helperProtocol(),
      basePath: request.nextUrl.basePath,
    };
    const scope = plugins.scope(info);
    // Under `never` (the host's: a domain's own `localePrefix`), a localized slug that belongs
    // to one of the host's locales names it. It ranks just before `accept-language` (last when that is not in
    // `order`), so a saved choice in the cookie still wins over it.
    const pathSlugLocale =
      compiled &&
      ((scope.scope && scope.scope.localePrefix) || localePrefix) === "never" &&
      !pathLocale
        ? slugLocale(compiled, pathname, scope.scope && scope.scope.locales)
        : undefined;
    // The routing rules: the app's own detector first (an answer the host does not serve
    // is the host's default, never another domain), then the shared steps (the prefix, the
    // sources in order with the slug in its place, the default locale an unprefixed non-root
    // path names under `as-needed` + `redirectOn: "root"`), among the host's locales.
    const config = {
      locales,
      defaultLocale,
      localePrefix,
      localePrefixes,
      localeDetection: detection,
    };
    // `candidates`: the locales a reselection may still choose, else every locale.
    const read = (source: LocaleDetectionSource, candidates: readonly string[] = locales) =>
      detectFromSource(
        request,
        source,
        candidates,
        defaultLocale,
        cookie ? cookie.name : undefined,
        headerName,
        queryParam,
        resolveHeader,
      );
    const selected: { locale: string; via: LocaleVia } =
      customLocale(
        customDetector ? customDetector(request) : undefined,
        locales,
        defaultLocale,
        scope.scope,
      ) || selectLocale(config, pathname, read, pathSlugLocale, { scope: scope.scope });
    const custom = selected.via === "custom";
    let { locale } = selected;
    // An answer that can depend on the visitor (the app's detector runs on every request; a
    // locale a source read is this visitor's cookie or header) is private: a redirect (307
    // whatever `redirectStatusCode` says), the routing's 404 and a continued page alike. A cache
    // would replay one visitor's answer to the next. Read after any reselection.
    let reselected = false;
    const visitor = () =>
      !!customDetector ||
      reselected ||
      (!!detection && selected.via !== "path" && selected.via !== "implied");
    const redirect = (url: string | URL, status: number) => {
      const response = NextResponse.redirect(url, visitor() ? 307 : status);
      if (visitor()) response.headers.set("Cache-Control", PRIVATE);
      return response;
    };
    // The rest of the path is READ in the prefix's locale
    // (else the selected one) and ANSWERED in the selected one. The core returns the page's
    // fixed point, whose public URL needs no further redirect, so there is one at most. Under
    // `never` it also reads the other locales' records of the one unprefixed table.
    const rest = stripLocalePrefix(pathname, locales, localePrefixes);
    let resolved =
      compiled && resolvePath(compiled, rest, pathLocale ?? locale, unprefixed, locale);
    // The core ignores one trailing slash; it is put back as written.
    const slash = rest.length > 1 && rest.endsWith("/") ? "/" : "";
    // The routing rules, decided before the locale header, the cookie and the rewrite: a
    // page `false` in the locale (`t: 1`) or outside i18n (`t: 2`).
    if (resolved && resolved.t) {
      // A locale the URL's prefix or the app's own detector named is not chosen again.
      // Its answer depends on the visitor wherever the app's own detector runs (it wins over
      // the prefix) or no prefix names the locale: not publicly cacheable.
      if (pathLocale || (resolved.t === 1 && custom))
        return notFound(request, locale, visitor(), scope.origin);
      const page = resolved;
      if (page.t === 2) {
        // At the page's own URL i18n is bypassed entirely; elsewhere (the canonical owner of
        // what the request named is that page) one redirect there, unprefixed, no cookie.
        const own = finishUrl(
          { ...routing, localePrefix: "never" },
          pathOf(compiled!, page, locale)! + slash,
          locale,
        );
        if (withoutTrailingSlash(encodePath(rest)) === withoutTrailingSlash(encodePath(own)))
          return NextResponse.next(forward(request, scope.origin));
        // The redirect to a page outside i18n: it writes no cookie, so the status follows
        // how the locale the path was read in was chosen.
        return redirect(
          locationOf(request, own, request.nextUrl.search),
          redirectStatus(selected.via, false, redirectStatusCode),
        );
      }
      // One reselection: the same sources in the same order, among the host's locales, a
      // locale kept only where the page has a URL at its destination (the core's `hasUrl`: the
      // URL-level identity rule, no encoder); the page and its captures stay, the path is not
      // read again.
      const ok = (l: string) =>
        hasUrl(compiled!, routing, page, l, 0, scope.destOf && scope.destOf(l, 0));
      const again = selectLocale(config, pathname, read, pathSlugLocale, {
        ok,
        scope: scope.scope,
      });
      reselected = true;
      if (!ok(again.locale)) return notFound(request, locale, visitor(), scope.origin);
      locale = again.locale;
      resolved = { t: 0, key: page.key, captures: page.captures, via: 2 };
    }

    const found = resolved && resolved.t === 0 ? resolved : undefined;
    const path = found ? pathOf(compiled!, found, locale) + slash : rest;
    // The domain the locale's URL goes to, chosen before the prefix (by THAT domain's
    // default). Another domain: ONE 307 there, ALWAYS prefixed (the destination has no cookie
    // for the locale: it reads it from the path, writes it and drops its default's prefix), with
    // the page's public path in the same response; no cookie here, before any other redirect.
    const dest = scope.destOf && scope.destOf(locale, 0);
    if (dest && dest.o) {
      let { search } = request.nextUrl;
      if (queryParam && request.nextUrl.searchParams.has(queryParam))
        search = setQueryParamInSuffix(search, queryParam, locale);
      const away = redirect(domainRedirectUrl(routing, path, locale, dest) + search, 307);
      away.headers.set(LOCALE_HEADER, locale);
      return away;
    }
    const requestHeaders = forward(request, scope.origin).request.headers;
    requestHeaders.set(LOCALE_HEADER, locale);
    // `op` 1 keeps the prefix the request carries where the locale has both URLs (the
    // default under `prefix-and-default`), so `/en/about` is answered where it stands.
    const op = incomingOp(routing, pathLocale, locale, dest);
    const publicPathname = finishUrl(routing, path, locale, { op, dest });
    let response: NextResponse;

    // Both comparisons ignore a single trailing slash. Whether a URL keeps one
    // is Next's `trailingSlash` decision, not ours, and comparing literally
    // made `/de/` redirect to ITSELF forever: the public path is `/de`, but
    // `nextUrl.clone()` re-serializes it with the slash the request carried,
    // so the two strings never converged.
    // Both sides in the one encoded form of the routing rules: `%c3%bc` and
    // `%C3%BC` are the same path, and so are `a&b` and `a%26b`.
    const isRedirect =
      withoutTrailingSlash(encodePath(pathname)) !==
      withoutTrailingSlash(encodePath(publicPathname));

    // The cookie is the record of the user's choice, so the server writes it for a
    // page the browser LOADS only: `Sec-Fetch-Dest` absent (a non-browser client)
    // or `document`. A client-router fetch may be a prefetch (Next removes its own
    // prefetch header before middleware runs; Next 16 re-prefetches the links of
    // the page being left), so it writes nothing, a redirect included; next-intl
    // has the same rule (`middleware/syncCookie.tsx`). A client navigation is
    // recorded in the browser instead: a named switch by `<Link locale>` and the
    // router (`localeSwitch.ts`), a landed navigation to a prefixed URL by the
    // routing provider (`context.tsx`).
    //
    // The default locale an unprefixed path names (`via: "implied"`) records
    // nothing: an opened link is not a choice of language.
    // Decided before the response, which the status depends on.
    const fetchDest = request.headers.get("sec-fetch-dest");
    // A reselected answer records nothing either: the cookie's locale was skipped.
    const recordsChoice =
      !reselected && selected.via !== "implied" && (fetchDest === null || fetchDest === "document");
    // A redirect that drops the request's prefix (`/en/about` to `/about` under `as-needed`,
    // any prefix under `never`) carries a named switch: it writes the cookie, and counts as
    // writing it whether or not this request does, so it is always 307 (a cached permanent one
    // would skip the switch's write on the next click).
    // Decided by the mode, not by reading the target: an unprefixed target may start with a
    // segment that is a locale code (`/en/de/x` to `/de/x`, the named leading-locale limit).
    const dropsPrefix =
      isRedirect && !!pathLocale && op === 0 && prefixAt(routing, locale, dest) !== 1;
    // A redirect whose locale is the path's and whose `Location` KEEPS the prefix writes
    // no cookie itself: its target, a document with the same prefix, writes it. So the
    // configured status reaches every client, one without the cookie too (a crawler, curl, a
    // first visit), and a cached permanent redirect skips no write.
    const keepsPrefix = isRedirect && selected.via === "path" && !reselected && !dropsPrefix;
    // a page that has no URL in the cookie's locale does not change the
    // visitor's language (the core's ONE rule; a named switch writes in the browser).
    const had = cookie ? request.cookies.get(cookie.name)?.value : undefined;
    const writesCookie =
      !!cookie &&
      recordsChoice &&
      !keepsPrefix &&
      had !== locale &&
      recordsLocale(compiled, routing, found, locale, had, undefined, scope.destOf);

    if (isRedirect) {
      // A locale query parameter the request carries names the locale the redirect
      // goes to, or the next request would select the stale one again. Other
      // parameters stay as they were written.
      let { search } = request.nextUrl;
      if (queryParam && request.nextUrl.searchParams.has(queryParam)) {
        search = setQueryParamInSuffix(search, queryParam, locale);
      }
      // After the cookie decision. A reselected locale came from the sources, not the path.
      const status = redirectStatus(
        reselected ? "detected" : selected.via,
        writesCookie || dropsPrefix,
        redirectStatusCode,
      );
      response = redirect(locationOf(request, publicPathname, search), status);
    } else {
      // The internal path is the page's key with its captures (Next's file router dispatches
      // it), or the rest as it is off the map. The segment is the locale code.
      const internal = found ? canonicalOf(compiled!, found) + slash : rest;
      const internalPathname = internal === "/" ? `/${locale}` : `/${locale}${internal}`;
      const middlewareInit = { request: { headers: requestHeaders } };
      if (withoutTrailingSlash(pathname) === withoutTrailingSlash(internalPathname)) {
        response = NextResponse.next(middlewareInit);
      } else {
        const url = request.nextUrl.clone();
        url.pathname = internalPathname;
        response = NextResponse.rewrite(url, middlewareInit);
      }
      // The headers of a CONTINUED response of a page the routing serves (a
      // reselected one included, or a path off the map): the `Link` header of `alternateLinks`.
      // Never on a redirect, the routing's own 404 or a page outside i18n (returned above).
      const add = plugins.continued(info, scope, { locale, ref: found, path: rest });
      for (const name in add) response.headers.set(name, add[name]!);
      if (visitor()) response.headers.set("Cache-Control", PRIVATE);
    }

    response.headers.set(LOCALE_HEADER, locale);

    if (cookie && writesCookie) {
      response.cookies.set(cookie.name, locale, {
        path: "/",
        maxAge: cookie.maxAge,
        sameSite: cookie.sameSite,
        // Secure in production, disabled in dev so localhost HTTP works, except for
        // SameSite=None, which a browser drops without Secure
        secure: cookie.secure && (!isDev || cookie.sameSite === "none"),
        ...(cookie.domain === undefined ? {} : { domain: cookie.domain }),
      });
    }

    return response;
  };
}

const PRIVATE = "private, no-store";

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
  // The documented matcher's own rule: the segment `_next` exactly (`/_nextgen` is a page).
  return pathname === "/_next" || pathname.startsWith("/_next/") || isApiPath;
}

/**
 * The 404 of the routing rules: a rewrite to Next's own `/_not-found` route, the app's
 * root not-found with status 404 for a document, an RSC and a prefetch request (probed on
 * Next 15 and 16; every other "missing" path is an app catch-all's). No cookie;
 * the locale header names the locale the request selected. `visitor`: the 404 was not decided
 * by the URL alone (the detector, or the reselection's cookie and Accept-Language), so the same
 * URL is a redirect for another visitor: `Cache-Control: private, no-store`, where Next would
 * serve its static not-found page as cacheable for a year.
 */
function notFound(
  request: NextRequest,
  locale: string,
  visitor: boolean,
  origin: string | undefined,
): NextResponse {
  // A plain URL: Next's URL object would put back the request's trailing slash.
  const { basePath, search } = request.nextUrl;
  const url = new URL(basePath + "/_not-found" + search, request.url);
  const init = forward(request, origin);
  init.request.headers.set(LOCALE_HEADER, locale);
  const response = NextResponse.rewrite(url, init);
  response.headers.set(LOCALE_HEADER, locale);
  if (visitor) response.headers.set("Cache-Control", PRIVATE);
  return response;
}

/**
 * The request headers a continued response forwards: the request's, without a client's own
 * domain and locale headers (only this middleware names the request's domain and locale
 * to Server Components; a skipped path gets neither). `origin` (the `domains` plugin's scope:
 * the configured origin of the request's domain, else ""): the request's domain for the links a
 * Server Component renders, sent as a TOKEN, the configured host only (the server maps it back
 * to `routing.domains`, never parses a URL out of a header); on every response the routing
 * decided, its 404 and a page outside i18n included.
 */
function forward(request: NextRequest, origin?: string): { request: { headers: Headers } } {
  const headers = new Headers(request.headers);
  headers.delete(DOMAIN_HEADER);
  headers.delete(LOCALE_HEADER);
  if (origin !== undefined)
    headers.set(DOMAIN_HEADER, origin && origin.slice(origin.indexOf("//") + 2));
  return { request: { headers } };
}

/** Drop a single trailing slash; the root path keeps its only slash. */
function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}
