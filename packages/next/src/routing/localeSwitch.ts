import type { UrlObject } from "url";
import { hasPrefixes, normalizeLocaleCookie, serializeLocaleCookie } from "@comvi/locale-routing";
import type { Routing } from "./types";

/**
 * An explicit locale switch: a navigation that NAMES its locale
 * (`router.push(href, { locale })`, `<Link locale>`) and asks for another one than
 * the page is in.
 *
 * Under `localePrefix: "as-needed"` the default locale's URL carries no prefix,
 * and under `"never"` no URL does. The middleware resolves such a URL from the
 * locale cookie (a `never` slug of one locale too yields to it), which still
 * holds the locale being switched AWAY from, and redirects straight back. Two things make the switch win, and both are needed:
 *
 * 1. The switch navigates to the locale-PREFIXED URL (`/en/about`), which the
 *    middleware reads as an explicit choice: it records the locale in the
 *    cookie and redirects to the public URL (`/about`). A prefixed URL is also
 *    its own entry in Next's client router cache, where the unprefixed one may
 *    hold a redirect that an earlier prefetch was answered with.
 * 2. The switch writes the cookie itself, in the browser. Next answers a
 *    navigation it has cached without a request, and the middleware records
 *    only a document request, never a client-router fetch (a redirect
 *    included). Only a
 *    navigation to a page of this app writes (`isAppNavigation`): an external
 *    URL or a bare `#`/`?` target changes no language.
 */

/** Whether a navigation goes to a page of this app: not an external URL, not a bare `#`/`?`. */
export function isAppNavigation(href: string | UrlObject): boolean {
  if (typeof href !== "string") {
    if (href.protocol || href.host || href.hostname) return false;
    href = typeof href.pathname === "string" ? href.pathname : "/";
  }
  return !/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^[/\\]{2}|^[#?]/.test(href);
}

const switchRoutingCache = new WeakMap<Routing, Routing>();

/**
 * What a switch builds its URL with (`op` 1): the routing itself where the mode has prefixes
 * (`op` 1 forces the locale's prefix there, the core's rule); under `never`, a copy with every
 * locale prefixed, so the middleware reads the switch's locale from the URL.
 */
export function getSwitchRouting(routing: Routing): Routing {
  if (hasPrefixes(routing.localePrefix)) return routing;
  let switchRouting = switchRoutingCache.get(routing);
  if (!switchRouting) {
    switchRouting = { ...routing, localePrefix: "always" };
    switchRoutingCache.set(routing, switchRouting);
  }
  return switchRouting;
}

/**
 * Record `locale` in the locale cookie, with the name and attributes the
 * middleware writes it with.
 *
 * Nothing is written for `localeCookie: false` or for a locale the routing
 * does not list. Without a routing config (`<I18nProvider>` with no `routing`
 * prop) the cookie is the default one, `comvi_locale` with default attributes:
 * the middleware does not record the fetch a client-side switch makes, so the
 * switch is the only thing that can.
 */
export function writeLocaleCookie(routing: Routing | null, locale: string): void {
  if (typeof document === "undefined" || (routing && !routing.locales.includes(locale))) return;
  const cookie = normalizeLocaleCookie(routing?.localeCookie);
  if (!cookie) return;
  // The middleware's policy: `secure` as configured, off in development only.
  document.cookie = serializeLocaleCookie(
    cookie,
    locale,
    cookie.secure && process.env.NODE_ENV !== "development",
  );
}
