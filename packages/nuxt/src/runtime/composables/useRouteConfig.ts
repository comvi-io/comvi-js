import { useRouting } from "../utils/routing";
import { finishUrl, splitPathAndSuffix } from "../_vendor/locale-routing";

export interface GetPathnameOptions {
  locale: string;
  /** The pathname (without locale prefix) */
  href: string;
}

/**
 * Get routing configuration and helpers — for alternate-link lists, language
 * switchers and other routing utilities.
 *
 * APP-SIDE ONLY. The module auto-imports this through `addImports`, which
 * populates `#imports` for the Nuxt app, not the Nitro server — and it reads
 * `useRuntimeConfig()` from `#app` with no event, so a Nitro route calling it
 * fails at request time. In a server route read the same values off the event:
 * `useRuntimeConfig(event).public.comvi`.
 *
 * @example
 * ```vue
 * <!-- components/AlternateLinks.vue -->
 * <script setup lang="ts">
 * // Pass the UNPREFIXED path; each returned `path` carries its locale prefix.
 * const { getAllLocalizedPaths } = useRouteConfig()
 *
 * const alternates = getAllLocalizedPaths('/about').map(({ locale, path }) => ({
 *   locale,
 *   href: `https://example.com${path}`,
 * }))
 * </script>
 * ```
 */
export function useRouteConfig() {
  const { routing } = useRouting();
  const { locales, defaultLocale, localePrefix } = routing;

  /**
   * Get localized pathname
   *
   * Converts a path to include the correct locale prefix based on configuration
   */
  function getPathname({ locale, href }: GetPathnameOptions): string {
    // `""` is "no URL" everywhere (lot D2); the root is written "/".
    if (href === "") return "";
    // The prefix by mode and the slash policy (5.7), the core's URL stages.
    const { pathname, suffix } = splitPathAndSuffix(href);
    // 5.4: on another domain, the locale's home, absolute.
    const dest = routing.destOf && routing.destOf(locale, 0);
    return finishUrl(routing, pathname, locale, { dest }) + suffix;
  }

  /**
   * Get all localized versions of a path
   *
   * Useful for generating alternates in sitemap
   */
  function getAllLocalizedPaths(href: string): Array<{ locale: string; path: string }> {
    return locales.map((locale) => ({
      locale,
      path: getPathname({ locale, href }),
    }));
  }

  return {
    locales,
    defaultLocale,
    localePrefix,
    getPathname,
    getAllLocalizedPaths,
  };
}
