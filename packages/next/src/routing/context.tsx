"use client";

import React, { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { extractLocaleFromPath, stripLocalePrefix } from "@comvi/locale-routing";
import type { Routing, RoutingConfig } from "./types";
import { defineRouting } from "./defineRouting";
import { writeLocaleCookie } from "./localeSwitch";

const RoutingContext = createContext<Routing | null>(null);

export interface RoutingProviderProps {
  routing: RoutingConfig;
  /** The locale the tree renders in: a new one means a navigation landed. */
  locale: string;
  children: React.ReactNode;
}

/**
 * The locale the browser records after a client navigation landed (routing contract 2.4,
 * "the client write in Next"): the page's locale changed and the URL names it by its
 * prefix. Next's middleware does not record a client-router fetch (it cannot tell one
 * from a prefetch), so a plain link `/about` → `/de/about` is recorded here, as Nuxt's
 * route middleware records it. An unprefixed URL records nothing.
 */
export function cookieAfterNavigation(
  routing: Routing,
  previous: string,
  locale: string,
  pathname: string,
): string | undefined {
  return previous !== locale && extractLocaleFromPath(pathname, routing.locales) === locale
    ? locale
    : undefined;
}

export function RoutingProvider({ routing, locale, children }: RoutingProviderProps) {
  const value = useMemo(() => defineRouting(routing), [routing]);
  const shown = useRef(locale);

  // Keep the public URL in the address bar. A locale switch navigates to the
  // locale-prefixed URL and the middleware redirects it to the public one
  // (`/en/about` → `/about` under `as-needed`), but Next 16 answers a repeated
  // switch from its client cache and keeps the URL that was asked for: the
  // right page under a URL the middleware would never leave standing. Only a
  // prefix the mode does not want is removed, so this is that same redirect.
  //
  // It reads the browser's URL when `locale` changes, not `usePathname()`: this
  // module is in the client entry's static graph, which must import in plain
  // Node ESM, and `next/navigation` does not resolve there.
  useEffect(() => {
    const { pathname } = location;
    const record = cookieAfterNavigation(value, shown.current, locale, pathname);
    shown.current = locale;
    if (record) writeLocaleCookie(value, record);
    const { locales, defaultLocale, localePrefix } = value;
    const pathLocale = extractLocaleFromPath(pathname, locales);
    if (
      pathLocale !== undefined &&
      (localePrefix === "never" || (localePrefix === "as-needed" && pathLocale === defaultLocale))
    ) {
      window.history.replaceState(
        null,
        "",
        stripLocalePrefix(pathname, locales) + location.search + location.hash,
      );
    }
  }, [locale, value]);
  return <RoutingContext.Provider value={value}>{children}</RoutingContext.Provider>;
}

export function useRoutingConfig(): Routing | null {
  return useContext(RoutingContext);
}
