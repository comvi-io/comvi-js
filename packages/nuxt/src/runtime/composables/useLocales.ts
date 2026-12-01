import type { LocaleObject } from "../../types";
import { routing } from "#build/comvi.routing";

/**
 * The configured locales, in `comvi.locales` order, each as its locale object (`code`, and the
 * `name`, `language` and `dir` the config gives it): the list a language switcher renders.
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
export function useLocales(): readonly LocaleObject[] {
  return routing.locales.map((code) => routing.localeObjects[code] ?? { code });
}
