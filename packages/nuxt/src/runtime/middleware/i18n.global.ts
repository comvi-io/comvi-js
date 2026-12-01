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
  setQueryParamInSuffix,
} from "../utils/locale-path";
import { detectLocale } from "../utils/detect";
import { pageOf, publicPath, settle } from "#build/comvi.pathnames";
import { finishUrl, splitLocalePrefix } from "../_vendor/locale-routing";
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
  let { pathname, suffix } = splitPathAndSuffix(to.fullPath || to.path);
  /** The request line's spelling replaced the route's: a redirect is an HTTP one (below). */
  let spelled = false;
  /** On the server: the request line was read (its spelling is this route's, byte for byte). */
  let exactRaw = false;
  // A direct entry is judged on the request as the browser sent it (fix round 2, B-1): Nitro
  // hands Nuxt's router a DECODED path, so `/de/artikel/%6Eeu` would be served as the page of
  // `/de/artikel/neu` and the browser, which routes the address bar as written, would hydrate
  // another page. When the request line is this route's URL in another spelling, its spelling
  // is read, and the middleware redirects it as it does a client navigation.
  if (import.meta.server) {
    const raw = nuxtApp.ssrContext?.event?.node?.req?.url;
    if (raw) {
      const base = (useRuntimeConfig().app?.baseURL ?? "/").replace(/\/+$/, "");
      const request = splitPathAndSuffix(raw);
      const path =
        base && (request.pathname === base || request.pathname.startsWith(base + "/"))
          ? request.pathname.slice(base.length) || "/"
          : request.pathname;
      const decode = (p: string) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return p;
        }
      };
      if (path === pathname) exactRaw = true;
      if (path !== pathname && decode(path) === decode(pathname)) {
        pathname = path;
        suffix = request.suffix;
        spelled = true;
      }
    }
  }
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

  // `comvi.pathnames` (design note C.4): the page is resolved BEFORE any effect, the path read
  // in the locale its prefix names (else the selected one) and answered in the selected one.
  // Without a map `#build/comvi.pathnames` is the prefix-only implementation.
  const { locale: urlLocale, rest } = splitLocalePrefix(pathname, locales);
  const decode = urlLocale ?? detected.locale;
  let page = pageOf(rest, decode, detected.locale);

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
  // Prefix modes are applied against the locale that actually rendered: a switch that failed
  // keeps the locale on screen, and the page's URL is that locale's. A leading run of `/` and
  // `\` left by the prefix (`/en//evil.com`) would be another origin to the browser and an
  // external URL `navigateTo` refuses: the core's `finishUrl` makes it one `/`.
  if (rendered !== detected.locale) page = pageOf(rest, decode, rendered);
  const localized = finishUrl(
    { defaultLocale, localePrefix },
    publicPath(page, rest, rendered),
    rendered,
  );
  // One page whatever the spelling (fix round A1): `settle` says whether the request is the
  // page's own URL (`undefined`), goes to it (`true`), or ends otherwise (its answer).
  const verdict = settle(to, page, pathname, localized, !import.meta.server || spelled || exactRaw);
  // An answer that is not the page or a redirect (the 404 of a table defect) records nothing.
  if (verdict === undefined || verdict === true) {
    // Routing contract 2.4, the same rule as `@comvi/next`. On the server a document load
    // records the locale it shows, except the default locale an unprefixed path names (an
    // opened link is not a choice of language). In the browser a navigation records it only
    // when it lands on another locale's prefixed URL (a named switch goes to one), and only
    // once the navigation commits: a later guard may still abort it (`utils/target.ts`).
    // Written once per request (fix round 2): Nuxt's error render runs this middleware again
    // on the same request, which must not send a second Set-Cookie.
    if (import.meta.server) {
      const context = nuxtApp.ssrContext?.event?.context as { _comviCookie?: string } | undefined;
      if (
        cookie &&
        !detected.implied &&
        cookie.value !== rendered &&
        context?._comviCookie !== rendered &&
        isDocumentRequest()
      ) {
        cookie.value = rendered;
        if (context) context._comviCookie = rendered;
      }
    } else if (
      cookie &&
      rendered !== shown &&
      cookie.value !== rendered &&
      extractLocaleFromPath(pathname, locales) === rendered
    ) {
      state._comviCookie = { ref: cookie, value: rendered };
    }
  }
  if (verdict !== undefined) {
    if (verdict !== true) return verdict;
    const queryParam = localeDetection ? localeDetection.queryParam : undefined;
    // A locale query parameter the request carries names the locale the redirect goes
    // to, or the next request would select the stale one again (as in `@comvi/next`).
    const keepsQuery =
      queryParam !== undefined && Object.prototype.hasOwnProperty.call(to.query ?? {}, queryParam);
    return navigateTo(
      `${localized}${keepsQuery ? setQueryParamInSuffix(suffix, queryParam!, rendered) : suffix}`,
      // To the same route in the router's (decoded) eyes: a router redirect would land on this
      // route again and run this again; the response redirects instead (Nuxt's `external`).
      spelled ? { redirectCode: 307, external: true } : { redirectCode: 307 },
    );
  }
});
