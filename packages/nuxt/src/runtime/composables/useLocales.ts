import type { LocaleObject } from "../../types";
import { routing } from "#build/comvi.routing";

/**
 * The configured locales, in `comvi.locales` order, each as its locale object (`code`, and the
 * `name`, `language` and `dir` the config gives it): the list a language switcher renders. The
 * list and its objects are frozen copies.
 *
 * @example
 * ```vue
 * <script setup lang="ts">
 * const locales = useLocales();
 * const switchLocalePath = useSwitchLocalePath();
 * </script>
 * <template>
 *   <NuxtLink v-for="l in locales" :key="l.code" :to="switchLocalePath(l.code)">{{ l.name }}</NuxtLink>
 * </template>
 * ```
 */
export function useLocales(): readonly Readonly<LocaleObject>[] {
  // Frozen copies: the build's objects are shared by every server request.
  return Object.freeze(
    routing.locales.map((code) => Object.freeze({ ...(routing.localeObjects[code] ?? { code }) })),
  );
}
