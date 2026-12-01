import { useNuxtApp, useRoute, useRouter, useRuntimeConfig } from "#app";
import { checkParams } from "#build/comvi.pathnames";
import { shallowRef, toValue, type MaybeRefOrGetter, type ShallowRef } from "vue";
import type { LocaleParams } from "../_vendor/locale-routing";
import type { RouteLike } from "../routing/names";

interface Bound {
  /** The path of the page that set them: never applied to another URL. */
  path: string;
  value: MaybeRefOrGetter<LocaleParams>;
}
type State = { _comviLocaleParams?: ShallowRef<Bound | undefined> };

/** The values of the page on screen, kept on the Nuxt app (one per request on the server). */
function state(): ShallowRef<Bound | undefined> {
  const nuxtApp = useNuxtApp() as unknown as State;
  if (!nuxtApp._comviLocaleParams) {
    const bound = (nuxtApp._comviLocaleParams = shallowRef<Bound | undefined>());
    // Gone once the app navigates away: a stale map never comes back with the URL.
    if (!import.meta.server)
      useRouter().afterEach((to) => {
        if (bound.value && bound.value.path !== (to as { path: string }).path)
          bound.value = undefined;
      });
  }
  return nuxtApp._comviLocaleParams;
}

/**
 * Translated parameter values of the page on screen, per locale (routing contract 5.2): the
 * language switch (`useSwitchLocalePath()`, a `<NuxtLinkLocale locale>` link to this page) and
 * `useLocaleHead()`'s hreflang and canonical name each locale's own slug. Values are DECODED; a
 * parameter a locale does not give keeps its current value.
 *
 * Call it in the page (its values belong to it: another page never gets them, and they are
 * cleared when the app navigates away). A switcher in a layout renders before the page's
 * setup on the server: its server HTML has the untranslated slug until hydration.
 *
 * @example
 * ```vue
 * <script setup>
 * const { data } = await useFetch(`/api/posts/${useRoute().params.slug}`)
 * useLocaleParams(() => ({ de: { slug: data.value.slugs.de } }))
 * </script>
 * ```
 */
export function useLocaleParams(value: MaybeRefOrGetter<LocaleParams>): void {
  const route = useRoute();
  // Development: values the page cannot use throw here, with the core's message. In
  // production a locale whose values are unusable simply has no URL (the switch gives "",
  // the head leaves it out).
  if (import.meta.dev) {
    const { locales, defaultLocale, localePrefix } = useRuntimeConfig().public.comvi;
    checkParams(route, toValue(value), { locales, defaultLocale, localePrefix });
  }
  state().value = { path: route.path, value };
}

/**
 * The values the page on screen set, if they are `route`'s. Called in a composable's setup:
 * the function it returns runs anywhere (a head entry is resolved outside the Nuxt context).
 */
export function useCurrentParams(): (route: RouteLike) => LocaleParams | undefined {
  const bound = state();
  return (route) => {
    const own = bound.value;
    return own && own.path === route.path ? toValue(own.value) : undefined;
  };
}
