"use client";

import { extractLocaleFromPath, prefixUse, stripLocalePrefix } from "@comvi/locale-routing";
import { noteCanonical, setCanonicalPath } from "./context";

/**
 * Keep the public URL in the address bar. A locale switch navigates to the locale-prefixed URL
 * and the middleware redirects it to the public one (`/en/about` → `/about` under `as-needed`),
 * but Next 16 answers a repeated switch from its client cache and keeps the URL that was asked
 * for: the right page under a URL the middleware would never leave standing. Only a prefix the
 * mode does not want is removed, so this is that same redirect. Only where the public URL has no
 * prefix (`prefixUse` 0): under `prefix-and-default` the default's prefixed URL is a 200 URL of
 * its own and stays. With domains the locale without a prefix is this domain's default. The
 * deployment base path is put back exactly once.
 */
setCanonicalPath((routing, dest, base, pathname) => {
  const { locales, defaultLocale, localePrefix, localePrefixes } = routing;
  const pathLocale = extractLocaleFromPath(pathname, locales, localePrefixes);
  const implied = pathLocale !== undefined && dest ? dest.destOf(pathLocale, 0).d : defaultLocale;
  if (pathLocale === undefined || prefixUse(localePrefix, pathLocale === implied) !== 0) return;
  const stripped = stripLocalePrefix(pathname, locales, localePrefixes);
  noteCanonical(pathname, stripped);
  window.history.replaceState(
    null,
    "",
    (base && stripped === "/" ? base : base + stripped) + location.search + location.hash,
  );
});

/**
 * Opt-in (render it once, under the routed `<I18nProvider>` of `@comvi/next/navigation`): after
 * a client navigation lands on a locale's prefixed URL that the mode serves without the prefix,
 * the address bar shows the public URL (`/en/about` → `/about` under `as-needed`), as the
 * middleware's redirect does for a document load. Importing the module sets the replace; it
 * renders nothing.
 */
export function CanonicalPath(): null {
  return null;
}
