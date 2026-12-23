"use client";

import { createElement, Suspense, useEffect, type ReactElement } from "react";
import { usePathname } from "next/navigation.js";
import { localizedRef, recordsLocale, usableValues } from "@comvi/next/routing-core";
import type { LocaleValues, Table } from "../routing/core";
import { addMapCookieRule, trackPath, type MapCookieRule as Rule } from "../routing/context";
import { currentPage } from "../routing/switch";

/**
 * The core's cookie rule in the browser for an app with `pathnames`: after a client navigation
 * lands, the routing provider records its locale only where the page has a URL in the cookie's
 * locale, or the navigation came from another locale of the same page (a switch): the page
 * the previous page's own switch names for the new locale, with the translated parameter values
 * it gave (`<LocaleParams>`). With domains the cookie locale's URL is read at its destination
 * and the page with the shared unprefixed locales, as the middleware reads them. Opt-in (O10):
 * an app renders `<MapCookieRule/>` of `@comvi/next/navigation` under the routed provider;
 * without it a landed navigation records its locale whatever page the cookie's locale has.
 */
export const mapCookieRule: Rule = (
  routing,
  locale,
  pathname,
  cookie,
  previous,
  previousPath,
  given,
  dest,
) => {
  const unprefixed = dest ? dest.unprefixed : undefined;
  const page = currentPage(routing, pathname, locale, unprefixed);
  const compiled = page.compiled as Table | undefined;
  const from =
    previousPath === undefined
      ? undefined
      : currentPage(routing, previousPath, previous, unprefixed);
  const records = (entry?: (typeof given)[number]) => {
    // Only the values the core accepts, never a throw in this effect (development: a locale whose
    // value is unusable has no switch URL on the page being left, so a landing in it is no switch;
    // production checks nothing and uses every value, as its switch does).
    const usable =
      entry && compiled && from!.ref
        ? usableValues(compiled, from!.ref, entry.value as LocaleValues)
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
  };
  // Values that came or went during the visit: a switch to any of them is one.
  const entries = given.filter((e) => from && e.pathname === from.rest);
  return entries.length ? entries.some(records) : records();
};

/** Tracks the path of every navigation (a same-locale one included). */
function Tracker(): null {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname !== null) trackPath(pathname);
  }, [pathname]);
  return null;
}

/**
 * Opt-in: the map's cookie rule (above), in effect only while mounted (once, under the routed
 * `<I18nProvider>`); it tracks the path of every navigation, so a switch is judged against the
 * page it actually leaves. It reads `usePathname()`, a dynamic hole under
 * Cache Components on a page without `generateStaticParams`: inside its own `<Suspense>` (it
 * renders nothing, so no fallback) the prerender of such a page passes.
 */
export function MapCookieRule(): ReactElement {
  useEffect(() => addMapCookieRule(mapCookieRule), []);
  return createElement(Suspense, null, createElement(Tracker));
}
