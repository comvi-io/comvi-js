import { useRuntimeConfig, useRoute } from "#app";
import {
  stripLocalePrefix,
  buildLocalizedPath,
  splitPathAndSuffix,
  setQueryParamInSuffix,
  switchPath,
} from "../utils/locale-path";
import { useLocale } from "../utils/locale";

/**
 * Returns the current route path with a different locale. When query-parameter
 * detection is configured, the generated URL keeps that parameter synchronized.
 *
 * For ANOTHER locale than the one on screen the URL always names it by its prefix, the
 * default locale under `as-needed` included (`/en/about`): the request records the choice
 * in the cookie and is redirected to the public path. For the locale on screen it is the
 * public path (`/about`), so the active link needs no redirect (routing contract 2.4).
 *
 * @example
 * ```vue
 * <script setup>
 * const switchLocalePath = useSwitchLocalePath()
 * </script>
 *
 * <template>
 *   <NuxtLink
 *     v-for="locale in ['en', 'de', 'uk']"
 *     :key="locale"
 *     :to="switchLocalePath(locale)"
 *   >
 *     {{ locale }}
 *   </NuxtLink>
 * </template>
 * ```
 */
export function useSwitchLocalePath() {
  const config = useRuntimeConfig();
  const { locales, defaultLocale, localePrefix, localeDetection } = config.public.comvi;
  const queryParam = localeDetection ? localeDetection.queryParam : undefined;
  const route = useRoute();
  const current = useLocale();

  /**
   * @param locale - must be in the configured locales list; an unknown one
   *   warns in dev mode and falls back to the default locale.
   */
  function switchLocalePath(locale: string): string {
    if (!locales.includes(locale)) {
      if (import.meta.dev) {
        console.warn(
          `[@comvi/nuxt] switchLocalePath called with invalid locale "${locale}". ` +
            `Available locales: ${locales.join(", ")}`,
        );
      }
      locale = defaultLocale;
    }

    const { pathname, suffix } = splitPathAndSuffix(route.fullPath || route.path);

    // A leading run of slashes left behind by prefix stripping would come back
    // as a protocol-relative `//evil.com`, turning the locale switcher on
    // `/en//evil.com` into an off-site link. Collapse the leading run only,
    // like `useLocalePath` and next's `localizePathname`.
    const cleanPath = stripLocalePrefix(pathname, locales).replace(/^[/\\]+/, "/");

    // Apply prefix based on mode and keep the configured locale query in sync.
    const publicPath = buildLocalizedPath(cleanPath, locale, defaultLocale, localePrefix);
    const localizedPath =
      locale === current.value
        ? publicPath
        : switchPath(publicPath, locale, defaultLocale, localePrefix);
    // A locale query parameter the URL already carries names the target locale; one it
    // does not carry is not added.
    const localizedSuffix =
      queryParam && new URLSearchParams(suffix.split("#")[0]).has(queryParam)
        ? setQueryParamInSuffix(suffix, queryParam, locale)
        : suffix;
    return `${localizedPath}${localizedSuffix}`;
  }

  return switchLocalePath;
}
