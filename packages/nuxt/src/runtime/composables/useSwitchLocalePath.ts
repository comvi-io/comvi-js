import { useRoute, useRouter } from "#app";
import { splitPathAndSuffix, setQueryParamInSuffix, switchPath } from "../utils/locale-path";
import { isMapped, routeNameIn, routeUrl } from "#build/comvi.pathnames";
import { useLocale } from "../utils/locale";
import { offMapPath, useCurrentParams, useMadeLinks } from "./useLocaleParams";
import { useRouting } from "../utils/routing";
import { routing as baked } from "#build/comvi.routing";

/**
 * Returns the current route path with a different locale. When query-parameter
 * detection is configured, the generated URL keeps that parameter synchronized.
 *
 * For ANOTHER locale than the one on screen the URL always names it by its prefix, the
 * default locale under `as-needed` included (`/en/about`): the request records the choice
 * in the cookie and is redirected to the public path. For the locale on screen it is the
 * public path (`/about`), so the active link needs no redirect.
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
export function useSwitchLocalePath(): (locale: string) => string {
  const switchPath = useSwitchPath();
  return (locale) => switchPath(locale);
}

/**
 * `useSwitchLocalePath()` for a route that need not be the one on screen: `at`, the target of
 * a navigation in progress (the plugin's `setLocale()` goes to THAT page in the new locale).
 */
export function useSwitchPath() {
  const { locales, localeDetection } = baked;
  const queryParam = localeDetection ? localeDetection.queryParam : undefined;
  const route = useRoute();
  const { routing } = useRouting();
  const current = useLocale();
  const currentParams = useCurrentParams();
  const router = useRouter();
  const made = useMadeLinks();

  /**
   * @param locale - one of the configured locales; another has no URL (`""`, an inert link, as
   *   `localePath` gives), with a warning in development.
   */
  function switchLocalePath(locale: string, at: typeof route = route): string {
    return made(make(locale, at), () => make(locale, at))[0];
  }

  function make(locale: string, at: typeof route): string {
    if (!locales.includes(locale)) {
      if (import.meta.dev) {
        console.warn(
          `[@comvi/nuxt] switchLocalePath called with invalid locale "${locale}". ` +
            `Available locales: ${locales.join(", ")}`,
        );
      }
      return "";
    }

    const { pathname, suffix } = splitPathAndSuffix(at.fullPath || at.path);

    // The page on screen in the target locale (a page of `comvi.pathnames` by its route name
    // and params), else the path without its prefix; a switch to another locale names it by its
    // prefix. A leading run of `/` and `\` left by prefix stripping (`/en//evil.com`) becomes
    // one `/` in the core's `finishUrl`. No URL there (switched off, another page's URL, or a
    // page outside i18n): "".
    const settings = routing;
    const sw = locale !== current.value;
    const values = currentParams(at);
    // A page off the map: its values merged over its params, through the router.
    const off = isMapped(at)
      ? undefined
      : offMapPath(router, at, locale, values, settings, (n, l) => routeNameIn(n, l, settings));
    const localizedPath =
      off === undefined
        ? routeUrl(at, pathname, locale, settings, sw, values)
        : off && (sw ? switchPath(off, locale, settings) : off);
    if (localizedPath === "") return "";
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
