import { checkRequiredRouting } from "@comvi/locale-routing";
import { checkRouting } from "./checkRouting";
import { makeRouting } from "./makeRouting";
import type { Href, HrefPathname, Pathnames, Routing, RoutingConfig, RoutingPlugin } from "./types";
import { withTable } from "./table";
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
 * Type guard to check if a string is a valid locale.
 *
 * Use this in layouts/pages to validate the locale parameter and get proper
 * TypeScript narrowing. It takes a value as a page has it: a param (`string | undefined`) or
 * `searchParams.get()` (`string | null`); `null` and `undefined` are not locales.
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
export function hasLocale<T extends string>(
  locales: readonly T[],
  locale: string | null | undefined,
): locale is T {
  return locales.includes(locale as T);
}

/**
 * What `getPathname()` takes: the href, the locale, `forcePrefix`, and with `domains` the
 * request's host.
 */
export interface GetPathnameOptions<K extends string = string> {
  locale: string;
  /**
   * The page: a concrete path without a locale prefix (`/blog/hello`), or a template
   * (`{ pathname: "/blog/[slug]", params: { slug: "hello" } }`, the routing rules).
   */
  href: Href<K>;
  /**
   * Always include the locale's prefix, where the mode would leave it out: the default locale
   * under `as-needed` and `prefix-and-default`, every locale under `never` (next-intl's
   * `forcePrefix`). The named switch's URL, as `redirect({ forcePrefix })` and `<Link locale>`
   * write it: when the browser LOADS it, the middleware records the locale in the cookie and
   * redirects to the public URL. A page outside i18n has no such URL (`""`).
   */
  forcePrefix?: boolean;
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
  const routing = withTable(config);

  return function getPathname({
    locale,
    href,
    forcePrefix,
    domain,
  }: GetPathnameOptions<string>): string {
    if (!locales.includes(locale as T)) {
      console.warn(
        `[@comvi/next] getPathname: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
      );
    }

    return urlOf(routing, href, locale, forcePrefix ? 1 : 0, helperDestOf(routing, domain));
  } as <K extends HrefPathname = string>(options: GetPathnameOptions<K>) => string;
}
