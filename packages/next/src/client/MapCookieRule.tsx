"use client";

import { recordsLocale, type CompiledPathnames } from "@comvi/locale-routing";
import { setMapCookieRule } from "../routing/context";
import { currentPage } from "../routing/utils";

/**
 * The core's cookie rule in the browser for an app with `pathnames`: after a client navigation
 * lands, the routing provider records its locale only where the page has a URL in the cookie's
 * locale, or the navigation came from another locale of the same page (a switch). The server
 * `<I18nProvider>` renders this client reference only when the routing has a map, so an app
 * without one loads none of the matcher.
 */
setMapCookieRule((routing, locale, pathname, cookie, previous, previousPath) => {
  const page = currentPage(routing, pathname, locale);
  const from =
    previousPath === undefined ? undefined : currentPage(routing, previousPath, previous);
  return recordsLocale(
    page.compiled as CompiledPathnames | undefined,
    routing,
    page.ref,
    locale,
    cookie,
    from && from.ref && { ref: from.ref, locale: previous },
  );
});

/** Renders nothing: importing this module sets the rule. */
export function MapCookieRule(): null {
  return null;
}
