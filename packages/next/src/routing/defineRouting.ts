import {
  checkRoutingOptions,
  compilePathnames,
  DEFINE_ROUTING_KEYS,
  DEFAULT_LOCALE_COOKIE,
  DEFAULT_LOCALE_PREFIX,
  prefixPath,
  toLocalized,
  validatePathnames,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { Pathnames, Routing, RoutingConfig } from "./types";

declare const __DEV__: boolean;

/**
 * Define routing configuration for your app: used by both the middleware and
 * the navigation components.
 *
 * @returns The same configuration with defaults applied
 *
 * @example
 * ```typescript
 * // i18n/routing.ts
 * import { defineRouting } from '@comvi/next';
 *
 * export const routing = defineRouting({
 *   locales: ['en', 'uk', 'de'],
 *   defaultLocale: 'en',
 *   localePrefix: 'as-needed',
 * });
 * ```
 */
export function defineRouting<const C extends RoutingConfig>(
  config: C & RoutingConfig<C["locales"][number]>,
): Routing<
  C["locales"][number],
  C["pathnames"] extends Pathnames<C["locales"][number]> ? C["pathnames"] : {}
> {
  // The client build checks in development only, so the check stays out of the
  // production client bundle; the server build (`./defineRouting.server`) always does.
  const routing = makeRouting(config);
  if (__DEV__) checkRouting(routing);
  return routing as never;
}

/** Check a routing config against the schema of `defineRouting` (routing contract 2.1, 2.2). */
export function checkRouting(config: Routing): void {
  checkRoutingOptions(config, DEFINE_ROUTING_KEYS, "@comvi/next");
  validatePathnames(config.pathnames, config.locales, "@comvi/next", {
    emptyRest: false,
    unprefixed: unprefixedLocales(config.localePrefix, config.locales),
  });
}

/**
 * `U` of the routing contract: the locales that share one unprefixed route table, every
 * locale under `never`. The validator and the middleware's `resolvePath` get the same list.
 */
export const unprefixedLocales = (
  localePrefix: string,
  locales: readonly string[],
): readonly string[] | undefined => (localePrefix === "never" ? locales : undefined);

/**
 * The routing object with its defaults applied and its locales deduplicated (a repeated
 * locale is one; the first wins). It is immutable: the `pathnames` lookups are compiled
 * once per map object, so a map changed afterwards would leave links on the old slugs.
 * The development build freezes it, the map included, so a change throws there.
 */
export function makeRouting(config: RoutingConfig): Routing {
  // Declarative on purpose: only `createMiddleware` reads `localeCookie`, and
  // it normalizes it through the shared schema there.
  const routing: Routing = {
    ...config,
    locales: [...new Set(config.locales)],
    localePrefix: config.localePrefix ?? DEFAULT_LOCALE_PREFIX,
    localeCookie: config.localeCookie ?? DEFAULT_LOCALE_COOKIE,
    pathnames: config.pathnames ?? {},
  };
  if (__DEV__) {
    for (const page of Object.values(routing.pathnames)) if (page) Object.freeze(page);
    Object.freeze(routing.pathnames);
    Object.freeze(routing.locales);
    Object.freeze(routing);
  }
  return routing;
}

/**
 * Type guard to check if a string is a valid locale.
 *
 * Use this in layouts/pages to validate the locale parameter and get proper
 * TypeScript narrowing.
 *
 * @example
 * ```typescript
 * import { hasLocale } from '@comvi/next';
 * import { routing } from '@/i18n/routing';
 * import { notFound } from 'next/navigation';
 *
 * export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
 *   const { locale } = await params;
 *
 *   if (!hasLocale(routing.locales, locale)) {
 *     notFound();
 *   }
 *
 *   // locale is now typed as 'en' | 'uk' | 'de'
 *   return <div>Locale: {locale}</div>;
 * }
 * ```
 */
export function hasLocale<T extends string>(locales: readonly T[], locale: string): locale is T {
  return locales.includes(locale as T);
}

export interface GetPathnameOptions {
  locale: string;
  /** The pathname (without locale prefix) */
  href: string;
}

/**
 * Creates a getPathname function bound to your routing configuration.
 *
 * Use this to construct localized pathnames for sitemaps, hreflang tags, and
 * canonical URLs.
 *
 * @example
 * ```typescript
 * // i18n/navigation.ts
 * import { createGetPathname } from '@comvi/next';
 * import { routing } from './routing';
 *
 * export const getPathname = createGetPathname(routing);
 * ```
 *
 * @example
 * ```typescript
 * // app/sitemap.ts
 * import { getPathname } from '@/i18n/navigation';
 * import { routing } from '@/i18n/routing';
 *
 * export default function sitemap() {
 *   const baseUrl = 'https://example.com';
 *   const pages = ['/', '/about', '/contact'];
 *
 *   return pages.flatMap((page) =>
 *     routing.locales.map((locale) => ({
 *       url: `${baseUrl}${getPathname({ locale, href: page })}`,
 *       lastModified: new Date(),
 *       alternates: {
 *         languages: Object.fromEntries(
 *           routing.locales.map((l) => [
 *             l,
 *             `${baseUrl}${getPathname({ locale: l, href: page })}`,
 *           ])
 *         ),
 *       },
 *     }))
 *   );
 * }
 * ```
 */
export function createGetPathname<T extends string>(
  config: Routing<T>,
): (options: GetPathnameOptions) => string {
  const { locales, defaultLocale, localePrefix, pathnames } = config;

  return function getPathname({ locale, href }: GetPathnameOptions): string {
    if (!locales.includes(locale as T)) {
      console.warn(
        `[@comvi/next] getPathname: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
      );
    }

    const compiled = compilePathnames(pathnames as PathnamesMap, false);
    return prefixPath(toLocalized(compiled, href, locale), locale, defaultLocale, localePrefix);
  };
}
