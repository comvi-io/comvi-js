"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { localizedRef, recordsLocale, type CompiledPathnames } from "@comvi/locale-routing";
import { setMapCookieRule, trackPath } from "../routing/context";
import { currentPage } from "../routing/utils";

/**
 * The core's cookie rule in the browser for an app with `pathnames`: after a client navigation
 * lands, the routing provider records its locale only where the page has a URL in the cookie's
 * locale, or the navigation came from another locale of the same page (a switch): the page
 * the previous page's own switch names for the new locale, with the translated parameter values
 * it gave (`<LocaleParams>`). The server `<I18nProvider>` renders this client reference only
 * when the routing has a map, so an app without one loads none of the matcher.
 */
setMapCookieRule((routing, locale, pathname, cookie, previous, previousPath, given) => {
  const page = currentPage(routing, pathname, locale);
  const compiled = page.compiled as CompiledPathnames | undefined;
  const from =
    previousPath === undefined ? undefined : currentPage(routing, previousPath, previous);
  const values = from && given.find((entry) => entry.pathname === from.rest);
  return recordsLocale(
    compiled,
    routing,
    page.ref,
    locale,
    cookie,
    from &&
      from.ref && {
        ref: values && compiled ? localizedRef(compiled, from.ref, values.value, locale) : from.ref,
        locale: previous,
      },
  );
});

/**
 * Importing this module sets the rule; rendered, it tracks the path of every navigation (a
 * same-locale one included), so a switch is judged against the page it actually leaves.
 */
export function MapCookieRule(): null {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname !== null) trackPath(pathname);
  }, [pathname]);
  return null;
}
