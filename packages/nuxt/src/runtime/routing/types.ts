import type { LocalePrefixMode, PageRef } from "../_vendor/locale-routing";

/** A route as vue-router hands it to a middleware or a component. */
export interface RouteLike {
  name?: unknown;
  path: string;
  params: Record<string, string | string[] | undefined>;
  matched?: readonly { aliasOf?: unknown }[];
}

export interface RoutingConfig {
  locales: readonly string[];
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
}

/**
 * What the runtime asks of `comvi.pathnames`. `#build/comvi.pathnames` is one of two
 * implementations, chosen at build time: `with-map` (the core's matcher and the name table)
 * or `no-map` (the prefix only), so an app without a map ships no matcher.
 */
export interface RoutingApi {
  /** The page a request path (without its prefix) names, read in `decode`, answered in `render`. */
  pageOf(rest: string, decode: string, render: string): PageRef | undefined;
  /** The prefix-less public path of the request in `render` (trailing slash kept). */
  publicPath(page: PageRef | undefined, rest: string, render: string): string;
  /**
   * The request `pathname` against the public URL `localized` and the page the map resolved:
   * `undefined` it is the page's URL; `true` redirect to `localized`; anything else ends the
   * navigation with that answer (a 404 rather than another page).
   */
  settle(
    route: RouteLike,
    page: PageRef | undefined,
    pathname: string,
    localized: string,
  ): true | undefined | unknown;
  /** The route of the page a route name names, in a locale. */
  routeNameIn(name: string, locale: string, config: RoutingConfig): string;
  /** The prefix-less path of the route on screen in a locale; `undefined`: it has none there. */
  currentPath(
    route: RouteLike,
    pathname: string,
    locale: string,
    config: RoutingConfig,
  ): string | undefined;
  /** The same for an alternate link: `undefined` where that URL is another page's. */
  alternatePath(
    route: RouteLike,
    pathname: string,
    locale: string,
    config: RoutingConfig,
  ): string | undefined;
  /** An href the app wrote (prefix-less path and suffix) as a URL in a locale. */
  localizeHref(href: string, locale: string, config: RoutingConfig): string;
}
