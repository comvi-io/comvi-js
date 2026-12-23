import { defineNuxtRouteMiddleware, useNuxtApp, useRouter } from "#app";
import { navOf, popped } from "../utils/target";

/**
 * The first route middleware of every navigation (the module puts it before the app's own):
 * it notes the navigation the router began last. Nuxt runs a navigation's middleware in one
 * router guard, and the router cancels an older navigation only when that guard ends, so a
 * middleware cannot ask the router whether its navigation is still the one in progress. The
 * i18n middleware asks this note instead, whatever an earlier middleware of the app awaited.
 * A `localeParams` function an older navigation still waits for is let go (`_comviOver`).
 * It also takes the navigation's Back or Forward mark before such a middleware can wait.
 */
export default defineNuxtRouteMiddleware((to) => {
  const nuxtApp = useNuxtApp();
  const state = nuxtApp as unknown as { _comviLatest?: unknown; _comviOver?: () => void };
  state._comviLatest = to;
  if (state._comviOver) state._comviOver();
  if (!import.meta.server) popped(nuxtApp, useRouter(), navOf(to));
});
