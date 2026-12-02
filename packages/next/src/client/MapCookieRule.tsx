"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  localizedRef,
  recordsLocale,
  usableValues,
  type CompiledPathnames,
  type LocaleParams,
} from "@comvi/locale-routing";
import { setMapCookieRule, trackPath } from "../routing/context";
import { currentPage } from "../routing/utils";

/**
 * The core's cookie rule in the browser for an app with `pathnames`: after a client navigation
 * lands, the routing provider records its locale only where the page has a URL in the cookie's
 * locale, or the navigation came from another locale of the same page (a switch): the page
 * the previous page's own switch names for the new locale, with the translated parameter values
 * it gave (`<LocaleParams>`). With domains the cookie locale's URL is read at its destination
 * and the page with the shared unprefixed locales, as the middleware reads them. The server
 * `<I18nProvider>` renders this client reference only
 * when the routing has a map, so an app without one loads none of the matcher.
 */
setMapCookieRule((routing, locale, pathname, cookie, previous, previousPath, given, dest) => {
  const unprefixed = dest ? dest.unprefixed : undefined;
  const page = currentPage(routing, pathname, locale, unprefixed);
  const compiled = page.compiled as CompiledPathnames | undefined;
  const from =
    previousPath === undefined
      ? undefined
      : currentPage(routing, previousPath, previous, unprefixed);
  const entry = from && given.find((e) => e.pathname === from.rest);
  // Only the values the core accepts (in production `<LocaleParams>` reports none), never a
  // throw in this effect. A locale whose value is unusable has no switch URL (`""`) on the page
  // being left, so a landing in it is no switch.
  const usable =
    entry && compiled && from.ref
      ? usableValues(compiled, from.ref, entry.value as LocaleParams)
      : undefined;
  const values = usable && usable.values;
  return recordsLocale(
    compiled,
    routing,
    page.ref,
    locale,
    cookie,
    from && from.ref && !(usable && usable.bad.has(locale))
      ? {
          ref: values ? localizedRef(compiled!, from.ref, values, locale) : from.ref,
          locale: previous,
        }
      : undefined,
    dest ? dest.destOf : undefined,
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
