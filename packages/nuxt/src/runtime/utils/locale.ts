import type { Ref } from "vue";
import { useNuxtApp } from "#app";

/** The Nuxt app as the plugin leaves it: the locale on screen, for the routing helpers. */
export type LocaleOnApp = { _comviLocale?: Ref<string> };

/**
 * The locale on screen, reactively: the binding's own `locale` slice of the app's instance, read
 * by the plugin outside any component, so it holds no namespace (an app may have no `default`).
 */
export const useLocale = (): Ref<string> => {
  const locale = (useNuxtApp() as unknown as LocaleOnApp)._comviLocale;
  if (import.meta.dev && !locale)
    throw Error(
      "[@comvi/nuxt] the Comvi plugin has not run, or failed, before this call (it sets the locale on screen)",
    );
  return locale!;
};
