import type { LocaleObject } from "../../types";
import { routing } from "#build/comvi.routing";

/**
 * The configured locales, in `comvi.locales` order, each as its locale object (`code`, and the
 * `name`, `language` and `dir` the config gives it, and no other field): the list a language
 * switcher renders. The list and its objects are frozen copies.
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
  // Frozen copies of the documented fields only: the build's objects are shared by every server
  // request, and a field the config adds (`meta: {…}`) would share its nested object.
  return Object.freeze(
    routing.locales.map((code) => {
      const given: LocaleObject = routing.localeObjects[code] ?? { code };
      const own: LocaleObject = { code: given.code };
      if (given.name !== undefined) own.name = given.name;
      if (given.language !== undefined) own.language = given.language;
      if (given.dir !== undefined) own.dir = given.dir;
      return Object.freeze(own);
    }),
  );
}
