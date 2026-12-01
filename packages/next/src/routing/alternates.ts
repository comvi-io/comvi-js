import { collectAlternates, outsideI18n } from "@comvi/locale-routing";
import type { GetPathnameOptions } from "./defineRouting";
import type { Routing } from "./types";
import { hrefOf, pageOf } from "./utils";

declare const __DEV__: boolean;

/** The `alternates` value of a page's metadata: paths, resolved by Next against `metadataBase`. */
export interface Alternates {
  /** The page's URL in this locale; absent when the page has none there (a page switched off in a locale, a later 0.8 release). */
  canonical?: string;
  /** One path per locale plus `x-default` (the default locale's); absent with `localePrefix: "never"`. */
  languages?: Record<string, string>;
}

/**
 * The `alternates` of a page for `generateMetadata`: its canonical URL in this
 * locale and, per locale, the hreflang URL. Every path is what `getPathname`
 * returns for that locale, without the query and the hash. `href` is the page's
 * canonical path with concrete values (`/blog/hello` for `/blog/[slug]`); another
 * locale's path is read as its page only when it has no parameters and exactly one page
 * has it (`/ueber-uns`), never a pattern (`/artikel/hello`: use the key). An external,
 * `?`/`#`-only or relative href has no alternates: `{}` (a development warning). Returns
 * paths: set `metadataBase` in the root layout, or Next leaves them relative. An unknown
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
  const { locales, defaultLocale, localePrefix } = routing;
  if (!locales.includes(locale as T)) {
    console.warn(
      `[@comvi/next] getAlternates: unknown locale "${locale}". Expected one of: ${locales.join(", ")}`,
    );
  }
  // Not a path of this app (an external URL, a `?`/`#`-only or relative href): no page, so
  // no alternates.
  if (!/^[/\\]/.test(href) && href !== "") {
    if (__DEV__)
      console.warn(
        `[@comvi/next] getAlternates: href "${href}" is not a path of this app; it has no alternates.`,
      );
    return {};
  }
  // A page outside i18n (5.3) has one URL, not localized: no alternates.
  const page = pageOf(routing, href);
  if (page && outsideI18n(page.compiled, page.ref.key)) return {};
  // Each locale's SEO URL once (the navigation helper, SEO operation: no query, no hash),
  // for `canonical`, `languages` and `x-default`. Under `never` there is no hreflang: no
  // URL belongs to one locale for every visitor (without `pathnames` one URL serves each
  // visitor's locale; with them, the middleware redirects a visitor whose cookie selects
  // another locale to that locale's URL).
  return collectAlternates(
    locales,
    defaultLocale,
    locale,
    localePrefix !== "never",
    (l) =>
      // `""`: the page has no URL in `l` (its URL there is another page's): left out.
      hrefOf(routing, href, l, 2) || undefined,
  );
}
