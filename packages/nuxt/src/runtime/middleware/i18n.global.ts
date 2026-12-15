import {
  abortNavigation,
  createError,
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
import { keepsCookie, offPage, pageOf, publicPath, settle, slugOf } from "#build/comvi.pathnames";
import {
  finishUrl,
  incomingOp,
  prefixUse,
  redirectStatus,
  splitLocalePrefix,
  type LocaleVia,
  type PageRef,
} from "../_vendor/locale-routing";
import { isDocumentRequest, useLocaleCookie } from "../utils/cookie";
import { navOf, owns, popped, switchTo, watchNavigations } from "../utils/target";
import { useCurrentParams } from "../composables/useLocaleParams";
import { resolveAcceptLanguage } from "#build/comvi.detection";
import { useRouting } from "../utils/routing";
import { notPage, type RouteLike } from "../routing/names";
import { routing as baked } from "#build/comvi.routing";

type Navigating = {
  _comviShown?: string;
  _comviCookie?: { ref: { value: string | null | undefined }; value: string; nav: unknown };
  _comviNavigating?: number;
  /** The route of the navigation the router began last (`start.global.ts`, the router hook). */
  _comviLatest?: unknown;
  /** What this navigation's switch resolved with, for the `setLocale()` that began it. */
  _comviFailed?: Error;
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
export default defineNuxtRouteMiddleware(async (to, from?: NuxtRouteLike) => {
  const nuxtApp = useNuxtApp();
  /** The navigation: its first route, which the router hands every redirect of it. */
  const nav = navOf(to);
  /** This navigation began with Back or Forward (read once, at its first run). */
  const pop = !import.meta.server && popped(nuxtApp, useRouter(), nav);
  if (!import.meta.server && nuxtApp.isHydrating && nuxtApp.payload.serverRendered) return;
  const state = nuxtApp as unknown as Navigating;
  // A newer navigation has begun: the router has cancelled this one already, and reports it
  // when this navigation's middleware end. Until then the rest would run over the newer
  // navigation: this middleware's own switch, cookie and redirect, and after it a page
  // middleware's `navigateTo()` (the router follows a cancelled navigation's redirect).
  const over = () => (state._comviLatest ?? to) !== to;
  // So a run that is over does nothing more and ends its navigation the way the router is about
  // to: with what vue-router (4 and 5) takes for its own failure of type 8, "cancelled by a
  // newer navigation" (an Error with that `type` that answers `in` for the router's private
  // mark). Unlike `false` (aborted), the router then leaves the history where the newer
  // navigation put it, for a push and for Back or Forward alike. Nuxt's router without pages
  // drops a navigation for any Error. On the server and in an SPA's hydration Nuxt answers an
  // Error with the error page: there the run only stops.
  const end = () =>
    import.meta.server || nuxtApp.isHydrating
      ? undefined
      : (new Proxy(Object.assign(new Error(), { type: 8, to, from }), {
          has: (failure, key) => typeof key == "symbol" || key in failure,
        }) as never);
  if (over()) return end();
  // Back or Forward to this URL, not a redirect of it. An SPA's first navigation is a load.
  const traversal = pop && nav === to && !nuxtApp.isHydrating;

  const routing = baked;
  const {
    locales,
    defaultLocale,
    localePrefix,
    localePrefixes,
    localeDetection,
    redirectStatusCode,
  } = routing;
  let { pathname, suffix } = splitPathAndSuffix(to.fullPath || to.path);
  /** The request line's spelling replaced the route's: a redirect is an HTTP one (below). */
  let spelled = false;
  /** On the server: the request line was read (its spelling is this route's, byte for byte). */
  let exactRaw = false;
  // A direct entry is judged on the request as the browser sent it: Nitro
  // hands Nuxt's router a DECODED path, so `/de/artikel/%6Eeu` would be served as the page of
  // `/de/artikel/neu` and the browser, which routes the address bar as written, would hydrate
  // another page. When the request line is this route's URL in another spelling, its spelling
  // is read, and the middleware redirects it as it does a client navigation.
  /** `app.baseURL` without its trailing slash (`""` at the root). */
  let base = "";
  if (import.meta.server) {
    const raw = nuxtApp.ssrContext?.event?.node?.req?.url;
    if (raw) {
      base = (useRuntimeConfig().app?.baseURL ?? "/").replace(/\/+$/, "");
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
  if (notPage(pathname)) return;

  const i18n = nuxtApp.$i18n;
  const cookie = useLocaleCookie();
  /** The server's request, whose marks hold for every run of the middleware in it. */
  const context = nuxtApp.ssrContext?.event?.context as
    { _comviCookie?: string; _comviReselected?: string; _comviRedirected?: boolean } | undefined;
  const { locale: urlLocale, rest } = splitLocalePrefix(pathname, locales, localePrefixes);
  // the host's scope and every URL's destination, BEFORE selection (`#build/comvi.hosts`:
  // nothing without `comvi.domains`).
  const { routing: settings, hosts } = useRouting();
  const input = {
    pathname,
    query: to.query,
    // A redirect of this navigation (a transit URL's 307 to its public path) reads the
    // choice its first run made, which is written only when the navigation commits. Another
    // navigation's choice counts only while the instance is in that locale (that switch
    // loaded, and its landing would write it).
    cookie:
      !import.meta.server &&
      (owns(useRouter(), state._comviCookie, nav) || state._comviCookie?.value === i18n.locale)
        ? state._comviCookie!.value
        : cookie?.value,
    header: import.meta.server ? (name: string) => useRequestHeaders([name])[name] : undefined,
    // Under `never` the one locale whose record the path is, on a path without a prefix.
    slug: slugOf(pathname, routing),
    scope: hosts.scope,
    traversal,
  };
  let detected = detectLocale(routing, input, resolveAcceptLanguage);

  // `comvi.pathnames`: the page is resolved BEFORE any effect, the path read
  // in the locale its prefix names (else the selected one) and answered in the selected one.
  // Without a map `#build/comvi.pathnames` is the prefix-only implementation.
  const decode = urlLocale ?? detected.locale;
  const r = pageOf(rest, decode, detected.locale);
  let page: PageRef | undefined = r && r.t === 0 ? r : undefined;
  /** `pathname` is the spelling the browser sent (a client navigation, or the request line). */
  const exact = !import.meta.server || spelled || exactRaw;
  // To the same route in the router's (decoded) eyes: a router redirect would land on this
  // route again and run this again; the response redirects instead (Nuxt's `external`). The
  // status is the core's rule, decided after the cookie: the configured one only for a
  // locale the path names and a response that writes no cookie, else 307. In the browser there is
  // no status on the wire (the router follows any redirect alike).
  // a redirect to another domain (`away`) is external, and counts as writing the cookie
  // (always 307): the destination's next response may drop the prefix and
  // write it, which a cached permanent redirect would shortcut.
  const redirect = (url: string, via: LocaleVia, writesCookie: boolean, away = false) => {
    const redirectCode = redirectStatus(via, writesCookie || away, redirectStatusCode);
    // The response is this redirect: the run Nuxt's server makes for its target in the same
    // request sets no `Link` header on it.
    if (import.meta.server && context) context._comviRedirected = true;
    // Nuxt gives an external redirect no `app.baseURL`: a re-spelled request's gets its base
    // (read above); another domain's URL is absolute.
    const href = spelled && !away ? base + url : url;
    return navigateTo(href, spelled || away ? { redirectCode, external: true } : { redirectCode });
  };
  // decided before `setLocale`, the cookie and the prefix. The 404 is
  // rendered in the locale first selected; nothing is written.
  const notFound = async () => {
    // Inside the navigation count: the plugin records a change outside a navigation.
    state._comviNavigating = (state._comviNavigating ?? 0) + 1;
    try {
      if (detected.locale !== i18n.locale) await switchTo(nuxtApp, detected.locale);
    } finally {
      state._comviNavigating--;
    }
    if (over()) return end();
    // Fatal: a client navigation shows the error page too, as a direct entry does (a non-fatal
    // error would only reject the navigation and leave the page on screen).
    return abortNavigation(
      createError({ statusCode: 404, statusMessage: "Page not found", fatal: true }),
    );
  };
  /** a locale reselected for a page switched off records no choice. */
  let reselected = false;
  // A page switched off or outside i18n: only an app with a map has one (`offPage` is
  // `#build/comvi.pathnames`'s, so an app without a map ships none of it).
  if (r && r.t) {
    const out = await offPage(r, {
      urlLocale,
      rest,
      pathname,
      suffix,
      exact,
      to,
      detected,
      config: settings,
      notFound,
      // The redirect to a page outside i18n writes no cookie: the status follows how the locale
      // the path was read in was chosen.
      redirect: (url) => redirect(url, detected.via, false),
      reselect: (ok) => detectLocale(routing, { ...input, ok }, resolveAcceptLanguage),
    });
    if (!("page" in out)) return out.answer;
    ({ detected, page } = out);
    reselected = true;
  }

  // the locale is not served on this host: ONE external 307 to the page on the locale's
  // home, its prefix always named, with no locale switch and no cookie (the destination selects
  // the locale by its path and writes it). Before any other redirect.
  if (hosts.away) {
    const path = publicPath(page, rest, detected.locale);
    const away = path === undefined ? undefined : hosts.away(path, detected.locale);
    if (away) return redirect(away + suffix, detected.via, false, true);
  }

  // The router hook that ends each navigation's work (and forgets the locale below) watches
  // every client navigation, a same-locale one included. A link to the URL on screen runs no
  // guard: the hook lets it supersede a pending switch.
  if (!import.meta.server) watchNavigations(nuxtApp, useRouter());
  // The locale of the page on screen when this navigation started, read from the instance at
  // its first run (a `setLocale()` outside a navigation changes it too) and kept across the
  // navigation's own redirects, which land as one: a client write needs it to have changed.
  const shown = (state._comviShown ??= i18n.locale);
  // A switch to another locale, or ANY navigation while a switch is still loading: every
  // newer navigation supersedes pending work. The router cancels the older navigation,
  // and the last `setLocale()` wins in the core (one to the locale on screen ends the
  // pending switch); the superseded run then records and redirects nothing.
  if (detected.locale !== i18n.locale || state._comviNavigating) {
    state._comviNavigating = (state._comviNavigating ?? 0) + 1;
    // While a route middleware runs, Nuxt answers `navigateTo()` with the location only. The
    // load is not middleware work: the flag is off while it waits, so the user's
    // `navigateTo()` (a click, a `<select>`) navigates and supersedes this switch, as a link
    // does. Only the navigation still in progress restores it: a superseded run would set it
    // again over a newer navigation that has already ended.
    const processing = state._processingMiddleware;
    if (!import.meta.server) delete state._processingMiddleware;
    try {
      // A failure is reported through `onError`; the locale on screen stays, and the URL
      // follows it below.
      // The instance's own switch, never the app's `setLocale()`, which navigates here.
      const failed = await switchTo(nuxtApp, detected.locale);
      // For the `setLocale()` that began this navigation: what it resolves with.
      if (!import.meta.server) state._comviFailed = failed;
    } finally {
      state._comviNavigating!--;
      if (!import.meta.server && !over()) state._processingMiddleware = processing;
    }
    if (over()) return end();
    // Under `never` the app's `setLocale()` is the switch itself, and one landed during the
    // wait: the locale on screen is neither this navigation's nor the one it started from. The
    // plugin, which records a change outside a navigation, took it for the navigation's own:
    // it is recorded here, at once, whatever becomes of the navigation (its redirect reads it).
    if (
      !import.meta.server &&
      cookie &&
      i18n.locale !== detected.locale &&
      i18n.locale !== shown &&
      cookie.value !== i18n.locale
    )
      cookie.value = i18n.locale;
  }

  const rendered = i18n.locale;
  // Prefix modes are applied against the locale that actually rendered: a switch that failed
  // keeps the locale on screen, and the page's URL is that locale's. A leading run of `/` and
  // `\` left by the prefix (`/en//evil.com`) would be another origin to the browser and an
  // external URL `navigateTo` refuses: the core's `finishUrl` makes it one `/`.
  if (rendered !== detected.locale && !reselected) {
    const again = pageOf(rest, decode, rendered);
    page = again && again.t === 0 ? again : undefined;
  }
  // The locale that rendered may have no URL for the page: a reselection whose switch failed
  // keeps a locale the page is switched off in. That is the 404, not a URL.
  const path = publicPath(page, rest, rendered);
  if (path === undefined) return notFound();
  // `trailingSlash` shapes the URL; `settle` ignores one trailing slash, so a slash alone
  // is never a redirect.
  // The request's own prefix is kept where the locale has both URLs (`incomingOp`: the default
  // under `prefix-and-default`): `/en/about` is answered where it stands.
  const dest = settings.destOf && settings.destOf(rendered, 0);
  const op = incomingOp(routing, urlLocale, rendered, dest);
  const localized = finishUrl(settings, path, rendered, { op, dest });
  // One page whatever the spelling: `settle` says whether the request is the
  // page's own URL (`undefined`), goes to it (`true`), or ends otherwise (its answer).
  const verdict = settle(to, page, pathname, localized, exact);
  // A reselection's redirect is followed in the same request (Nuxt's server) or navigation
  // (the browser): its own run records nothing either. The mark lives with the
  // request (`event.context`) or the app, and is the URL the redirect goes to.
  const holder = (import.meta.server ? nuxtApp.ssrContext?.event?.context : nuxtApp) as
    { _comviReselected?: string } | undefined;
  const followed = !!holder && holder._comviReselected === pathname;
  if (followed) delete holder!._comviReselected;
  // a redirect whose locale the path names and whose target KEEPS that
  // prefix writes no cookie: the target page's own load does. So a configured 301/308 is what
  // a client without the cookie sees too (a first visit, a crawler). On the server Nuxt follows
  // this redirect inside the same request, and that run answers with this redirect's response:
  // it records nothing either (the mark below); the browser's request for the Location writes
  // it. A redirect that drops the request's prefix (the named switch) still writes it.
  // By the mode, never by reading the target: `/en/de/about` drops `en` and
  // lands on a path that starts with another locale code.
  const dropsPrefix =
    !!urlLocale &&
    op !== 1 &&
    prefixUse(localePrefix, rendered === (dest ? dest.d : defaultLocale)) !== 1;
  const via = reselected || followed ? "detected" : detected.via;
  const deferred = verdict === true && via === "path" && !dropsPrefix;
  /** This response writes the locale cookie (the status is decided after it). */
  let writes = false;
  // An answer that is not the page or a redirect (the 404 of a table defect) records nothing;
  // nor does a reselected locale.
  if ((verdict === undefined || verdict === true) && !reselected && !followed) {
    // the same rule as `@comvi/next`. On the server a document load
    // records the locale it shows, except the default locale an unprefixed path names (an
    // opened link is not a choice of language). In the browser a navigation records it only
    // when it lands on another locale's prefixed URL (a named switch goes to one), or when Back
    // or Forward lands on the default locale's unprefixed URL (where a named switch to it
    // landed, `/` included), and only once the navigation commits: a later guard may
    // still abort it (`utils/target.ts`).
    // Written once per request: Nuxt's error render runs this middleware again
    // on the same request, which must not send a second Set-Cookie.
    if (import.meta.server) {
      if (
        cookie &&
        !detected.implied &&
        !deferred &&
        cookie.value !== rendered &&
        context?._comviCookie !== rendered &&
        !(urlLocale && keepsCookie(rendered, cookie.value, page, settings)) &&
        // Nuxt renders an HTML error page in a second app, on an internal request with a fresh
        // context: the page's own run has written the cookie already.
        !(nuxtApp.ssrContext as { error?: unknown } | undefined)?.error &&
        isDocumentRequest()
      ) {
        cookie.value = rendered;
        writes = true;
        if (context) context._comviCookie = rendered;
      }
    } else if (
      cookie &&
      (rendered !== shown || (traversal && detected.implied)) &&
      cookie.value !== rendered &&
      (extractLocaleFromPath(pathname, locales, localePrefixes) === rendered ||
        // only a stored cookie is updated: a traversal creates none
        (detected.implied && traversal && !!cookie.value)) &&
      !keepsCookie(
        rendered,
        cookie.value,
        page,
        settings,
        from && {
          route: from as unknown as RouteLike,
          locale: shown,
          values: useCurrentParams()(from as unknown as RouteLike),
        },
      )
    ) {
      state._comviCookie = { ref: cookie, value: rendered, nav };
    }
  }
  // the `Link` header of a continued response, set in the server
  // branch by the core's one rule: the page in the locale it renders in (a reselected one
  // included) or the path off the map; never on a redirect or the routing's own 404 (they
  // returned above or return below), never for a page outside i18n (bypassed above).
  // Never for a path the router matched no record for (the app's 404), whose header would
  // repeat the visitor's path once per locale (the core bounds the value's size for a page too).
  if (
    import.meta.server &&
    verdict === undefined &&
    hosts.continued &&
    !context?._comviRedirected &&
    !(to.matched && !to.matched.length)
  ) {
    const res = nuxtApp.ssrContext?.event?.node?.res;
    const headers = hosts.continued({ locale: rendered, ref: page, path: rest });
    if (res) for (const name in headers) res.setHeader(name, headers[name]!);
  }
  if (verdict !== undefined) {
    if (verdict !== true) return verdict;
    const queryParam = localeDetection ? localeDetection.queryParam : undefined;
    // A locale query parameter the request carries names the locale the redirect goes
    // to, or the next request would select the stale one again (as in `@comvi/next`).
    const keepsQuery =
      queryParam !== undefined && Object.prototype.hasOwnProperty.call(to.query ?? {}, queryParam);
    if ((reselected || followed || (deferred && import.meta.server)) && holder)
      holder._comviReselected = localized;
    // A redirect that drops the request's prefix (`/en/about` → `/about` under `as-needed`, any
    // prefix under `never`) carries a named switch: it counts as writing the cookie (a cached
    // permanent redirect would skip the next switch's write). A reselected locale came
    // from the sources, not the path.
    return redirect(
      `${localized}${keepsQuery ? setQueryParamInSuffix(suffix, queryParam!, rendered) : suffix}`,
      via,
      writes || dropsPrefix,
    );
  }
});
