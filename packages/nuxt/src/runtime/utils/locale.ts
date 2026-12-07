import type { Ref } from "vue";
import { useNuxtApp } from "#app";

/**
 * The locale on screen, reactively: the binding's own `locale` slice of the app's instance, read
 * by the plugin outside any component, so it holds no namespace (an app may have no `default`).
 */
export const useLocale = (): Ref<string> =>
  (useNuxtApp() as unknown as { _comviLocale: Ref<string> })._comviLocale;
