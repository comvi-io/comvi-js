/**
 * Smoke instrumentation (fix round E1): an app's global middleware file runs before the
 * module's, on every navigation the router starts (a redirected one included), so a test
 * counts the route middleware's redirects in the browser.
 */
export default defineNuxtRouteMiddleware(() => {
  if (import.meta.client) {
    const w = window as unknown as { __comviNav?: number };
    w.__comviNav = (w.__comviNav ?? 0) + 1;
  }
});
