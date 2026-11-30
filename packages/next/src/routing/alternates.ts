import {
  compilePathnames,
  prefixPath,
  resolvePath,
  toLocalized,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { GetPathnameOptions } from "./defineRouting";
import type { Routing } from "./types";

/** The `alternates` value of a page's metadata: paths, resolved by Next against `metadataBase`. */
export interface Alternates {
  /** The page's URL in this locale; absent when the page has none there (a page switched off in a locale, a later 0.8 release). */
  canonical?: string;
  /** One path per locale plus `x-default` (the default locale's); absent with `localePrefix: "never"`. */
  languages?: Record<string, string>;
}

/**
 * The `alternates` of a page for `generateMetadata`: its canonical URL in this
 * locale and, per locale, the hreflang URL. Every path is exactly what
 * `getPathname` returns for that locale. `href` is the page's `pathnames` key
 * (its canonical path): no locale prefix, no query, no hash. Returns paths: set
 * `metadataBase` in the root layout, or Next leaves them relative. An unknown
 * `locale` warns and is not rejected: validate it first.
 *
 * @example
 * ```typescript
 * export async function generateMetadata({ params }) {
 *   const { locale } = await params;
 *   if (!hasLocale(routing.locales, locale)) notFound();
 *   return { alternates: getAlternates(routing, { locale, href: '/admin' }) };
 * }
 * ```
 */
export function getAlternates<T extends string>(
  routing: Routing<T>,
  { locale, href }: GetPathnameOptions,
): Alternates {
  const { locales, defaultLocale, localePrefix, pathnames } = routing;
  const compiled = compilePathnames(pathnames as PathnamesMap, false);
  // `href` is a key: read in no locale, only a key resolves with `via: 1`, so a localized
  // slug is not mapped back to its page here.
  const found = compiled && resolvePath(compiled, href, "");
  const isKey = !!found && found.t === 0 && found.via === 1;
  const pathIn = (l: string) =>
    prefixPath(isKey ? toLocalized(compiled, href, l) : href, l, defaultLocale, localePrefix);

  if (!locales.includes(locale as T)) {
    console.warn(
      `[@comvi/next] getAlternates: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
    );
  }

  const canonical = pathIn(locale);
  // No URL belongs to one locale for every visitor: without `pathnames` one URL
  // serves each visitor's locale (cookie, Accept-Language). With them, a slug of
  // one locale answers in it to a visitor without a cookie, and the middleware
  // redirects a visitor whose cookie selects another locale to that locale's URL.
  if (localePrefix === "never") return { canonical };

  const languages: Record<string, string> = {};
  for (const l of locales) languages[l] = pathIn(l);
  languages["x-default"] = languages[defaultLocale];
  return { canonical, languages };
}
