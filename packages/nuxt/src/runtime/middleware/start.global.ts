import { defineNuxtRouteMiddleware, useNuxtApp } from "#app";

/**
 * The first route middleware of every navigation (the module puts it before the app's own):
 * it notes the navigation the router began last. Nuxt runs a navigation's middleware in one
 * router guard, and the router cancels an older navigation only when that guard ends, so a
 * middleware cannot ask the router whether its navigation is still the one in progress. The
 * i18n middleware asks this note instead, whatever an earlier middleware of the app awaited.
 */
export default defineNuxtRouteMiddleware((to) => {
  (useNuxtApp() as unknown as { _comviLatest?: unknown })._comviLatest = to;
});
