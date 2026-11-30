import {
  defineNuxtRouteMiddleware,
  useRuntimeConfig,
  navigateTo,
  useNuxtApp,
  useRequestHeaders,
  useRouter,
} from "#app";
import {
  extractLocaleFromPath,
  splitPathAndSuffix,
  stripLocalePrefix,
  buildLocalizedPath,
  setQueryParamInSuffix,
} from "../utils/locale-path";
import { detectLocale } from "../utils/detect";
import { isDocumentRequest, useLocaleCookie } from "../utils/cookie";
import { watchNavigations } from "../utils/target";
import { resolveAcceptLanguage } from "#build/comvi.detection";

type Navigating = {
  _comviShown?: string;
  _comviCookie?: { ref: { value: string | null | undefined }; value: string };
  _comviNavigating?: number;
  _comviNavigation?: number;
  _processingMiddleware?: unknown;
};

/**
 * One direction: route → instance. Resolves the target's locale with the plugin's
 * resolver, awaits `$i18n.setLocale(target)` (the old locale stays on screen until the
 * target's catalogs settle), records the cookie, and redirects to the URL of the locale
 * on screen when the path does not match it (prefix normalization, or a switch that
 * failed: the instance kept its locale and reported the failure through `onError`).
 *
 * At hydration it does nothing: the server resolved this URL, and the instance starts in
 * the payload's locale.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const nuxtApp = useNuxtApp();
  if (!import.meta.server && nuxtApp.isHydrating && nuxtApp.payload.serverRendered) return;

  const routing = useRuntimeConfig().public.comvi;
  const { locales, defaultLocale, localePrefix, localeDetection } = routing;
  const { pathname, suffix } = splitPathAndSuffix(to.fullPath || to.path);
  // Nuxt internals and API endpoints are not pages.
  if (pathname.startsWith("/_nuxt") || pathname === "/api" || pathname.startsWith("/api/")) return;

  const i18n = nuxtApp.$i18n;
  const cookie = useLocaleCookie();
  const detected = detectLocale(
    routing,
    {
      pathname,
      query: to.query,
      // A redirect of this navigation (a transit URL's 307 to its public path) reads the
      // choice its first run made, which is written only when the navigation commits.
      cookie: (nuxtApp as unknown as Navigating)._comviCookie?.value ?? cookie?.value,
      header: import.meta.server ? (name) => useRequestHeaders([name])[name] : undefined,
    },
    resolveAcceptLanguage,
  );

  const state = nuxtApp as unknown as Navigating;
  // The locale of the page on screen when this navigation started (kept across its own
  // redirects, which land as one navigation): a client write needs it to have changed.
  const shown = (state._comviShown ??= i18n.locale);
  // A switch to another locale, or ANY navigation while a switch is still loading: every
  // newer navigation supersedes pending work. The router cancels the older navigation,
  // and the last `setLocale()` wins in the core (one to the locale on screen ends the
  // pending switch); the superseded run then records and redirects nothing.
  if (detected.locale !== i18n.locale || state._comviNavigating) {
    const id = (state._comviNavigation = (state._comviNavigation ?? 0) + 1);
    state._comviNavigating = (state._comviNavigating ?? 0) + 1;
    // A link to the URL on screen runs no guard: the router's hooks let it supersede this.
    if (!import.meta.server) watchNavigations(nuxtApp, useRouter());
    // While a route middleware runs, Nuxt answers `navigateTo()` with the location only. The
    // load is not middleware work: the flag is off while it waits, so the user's
    // `navigateTo()` (a click, a `<select>`) navigates and supersedes this switch, as a link
    // does. Only the latest run restores it: a superseded one would set it again over a newer
    // navigation that has already ended, until its own navigation's remaining guards end.
    const processing = state._processingMiddleware;
    if (!import.meta.server) delete state._processingMiddleware;
    try {
      // A failure is reported through `onError`; the locale on screen stays, and the URL
      // follows it below.
      await i18n.setLocale(detected.locale);
    } finally {
      state._comviNavigating!--;
      if (!import.meta.server && id === state._comviNavigation)
        state._processingMiddleware = processing;
    }
    if (id !== state._comviNavigation) return;
  }

  const rendered = i18n.locale;
  // Routing contract 2.4, the same rule as `@comvi/next`. On the server a document load
  // records the locale it shows, except the default locale an unprefixed path names (an
  // opened link is not a choice of language). In the browser a navigation records it only
  // when it lands on another locale's prefixed URL (a named switch goes to one), and only
  // once the navigation commits: a later guard may still abort it (`utils/target.ts`).
  if (import.meta.server) {
    if (cookie && !detected.implied && cookie.value !== rendered && isDocumentRequest())
      cookie.value = rendered;
  } else if (
    cookie &&
    rendered !== shown &&
    cookie.value !== rendered &&
    extractLocaleFromPath(pathname, locales) === rendered
  ) {
    state._comviCookie = { ref: cookie, value: rendered };
  }

  // Prefix modes are applied against the locale that actually rendered.
  // A leading run of `/` and `\` left by the prefix (`/en//evil.com`) would be another
  // origin to the browser and an external URL `navigateTo` refuses: the core's
  // `finishUrl` (through `buildLocalizedPath`) makes it one `/`.
  const localized = buildLocalizedPath(
    stripLocalePrefix(pathname, locales),
    rendered,
    defaultLocale,
    localePrefix,
  );
  if (localized !== pathname) {
    const queryParam = localeDetection ? localeDetection.queryParam : undefined;
    // A locale query parameter the request carries names the locale the redirect goes
    // to, or the next request would select the stale one again (as in `@comvi/next`).
    const keepsQuery =
      queryParam !== undefined && Object.prototype.hasOwnProperty.call(to.query ?? {}, queryParam);
    return navigateTo(
      `${localized}${keepsQuery ? setQueryParamInSuffix(suffix, queryParam!, rendered) : suffix}`,
      { redirectCode: 307 },
    );
  }
});
