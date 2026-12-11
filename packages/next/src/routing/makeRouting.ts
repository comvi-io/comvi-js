import { DEFAULT_LOCALE_COOKIE, DEFAULT_LOCALE_PREFIX, hasPrefixes } from "@comvi/locale-routing";
import type { Routing, RoutingConfig } from "./types";

declare const __DEV__: boolean;

/**
 * The routing object with its defaults applied and its locales deduplicated (a repeated
 * locale is one; the first wins). It is immutable: the `pathnames` lookups are compiled
 * once per map object, so a map changed afterwards would leave links on the old slugs.
 * The development build freezes it, the map included, so a change throws there.
 */
export function makeRouting(config: RoutingConfig): Routing {
  // Declarative on purpose: only `createMiddleware` reads `localeCookie`, and
  // it normalizes it through the shared schema there.
  const localePrefix = config.localePrefix ?? DEFAULT_LOCALE_PREFIX;
  const { localePrefixes, ...rest } = config;
  const routing: Routing = {
    ...rest,
    locales: [...new Set(config.locales)],
    localePrefix,
    localeCookie: config.localeCookie ?? DEFAULT_LOCALE_COOKIE,
    pathnames: config.pathnames ?? {},
    // always a list, so `createMiddleware({ ...routing, use: [...routing.use, alternateLinks()] })`
    // a copy: the development build freezes the routing's list, never the caller's own array
    use: Array.isArray(config.use) ? [...config.use] : (config.use ?? []),
    // Inert under `never` (no URL has a prefix), as the shared normalization drops it
    ...(localePrefixes &&
      Object.keys(localePrefixes).length > 0 &&
      hasPrefixes(localePrefix) && { localePrefixes: localePrefixes as Record<string, string> }),
  };
  if (__DEV__) {
    for (const page of Object.values(routing.pathnames)) if (page) Object.freeze(page);
    Object.freeze(routing.pathnames);
    Object.freeze(routing.locales);
    Object.freeze(routing.use);
    Object.freeze(routing);
  }
  return routing;
}
