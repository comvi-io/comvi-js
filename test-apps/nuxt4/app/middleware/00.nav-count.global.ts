/**
 * Smoke instrumentation (fix round E1): an app's global middleware file runs before the
 * module's, on every navigation the router starts (a redirected one included), so a test
 * counts the route middleware's redirects in the browser.
 */
export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.client) {
    const w = window as unknown as { __comviNav?: number };
    w.__comviNav = (w.__comviNav ?? 0) + 1;
  }
  // Lot C1 fix S1: a navigation a guard aborts (`?abort`): the page on screen stays.
  if ("abort" in to.query) return abortNavigation();
});
