import {
  checkRequiredRouting,
  DEFAULT_LOCALE_COOKIE,
  DEFAULT_LOCALE_PREFIX,
  hasPrefixes,
} from "@comvi/locale-routing";
import { checkRouting } from "./checkRouting";
import type { Href, HrefPathname, Pathnames, Routing, RoutingConfig, RoutingPlugin } from "./types";
import { helperDestOf, urlOf } from "./utils";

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
> & { readonly use: readonly RoutingPlugin[] } {
  // The client build checks in development only: `./checkRouting` is reached only from dead
  // code in the production build, so no bundler (Turbopack included) ships the validator to
  // the browser. The server build (`./defineRouting.server`) also checks during `next build`.
  // The two required keys first, in production too (a few bytes, the code alone there):
  // `makeRouting` reads `locales` as a list of codes, and a hole in it would throw an uncoded
  // `TypeError` later, in a helper.
  checkRequiredRouting(config, "@comvi/next");
  const routing = makeRouting(config);
  if (__DEV__) checkRouting(routing, config);
  return routing as never;
}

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

/** What `getPathname()` takes: the href, the locale, and with `domains` the request's host. */
export interface GetPathnameOptions<K extends string = string> {
  locale: string;
  /**
   * The page: a concrete path without a locale prefix (`/blog/hello`), or a template
   * (`{ pathname: "/blog/[slug]", params: { slug: "hello" } }`, the routing rules).
   */
  href: Href<K>;
  /**
   * With `domains`: the host the URL is for (the request's,
   * `(await headers()).get("host")`). A locale this domain serves gets a relative URL, prefixed
   * by this domain's default; another locale an absolute URL on its home. Unset (or another
   * host): the locale's home, absolute.
   */
  domain?: string;
}

/**
 * Creates a getPathname function bound to your routing configuration.
 *
 * Use this to construct localized pathnames for sitemaps, hreflang tags, and
 * canonical URLs. It returns `""` when the page has no URL in `locale` (its URL there is
 * another page's): leave that entry out.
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
 *   const pages = ['/', '/about', '/contact'];
 *   return pages.flatMap((page) =>
 *     routing.locales.flatMap((locale) => {
 *       const path = getPathname({ locale, href: page });
 *       // "" is "no URL in this locale"; with domains the result is absolute already
 *       return path ? [{ url: new URL(path, 'https://example.com').href }] : [];
 *     }),
 *   );
 * }
 * ```
 */
export function createGetPathname<T extends string>(
  config: Routing<T>,
): <K extends HrefPathname = string>(options: GetPathnameOptions<K>) => string {
  const { locales } = config;

  return function getPathname({ locale, href, domain }: GetPathnameOptions<string>): string {
    if (!locales.includes(locale as T)) {
      console.warn(
        `[@comvi/next] getPathname: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
      );
    }

    return urlOf(config, href, locale, 0, undefined, helperDestOf(config, domain));
  } as <K extends HrefPathname = string>(options: GetPathnameOptions<K>) => string;
}
