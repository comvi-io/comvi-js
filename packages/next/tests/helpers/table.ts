// The routing core reads the table `withComvi()` generates (`routing.t`), never the map. The
// helpers a browser component reaches through the routing provider get it there (the
// development provider computes it); a test that calls them directly gives a routing with its
// table, as the provider and the server helpers do (`withTable`).
import type { UrlObject } from "url";
import type { DestOf } from "../../src/routing/context";
import { browserTable, type PathnamesMap } from "@comvi/locale-routing";
import type { Href, LocaleParamsValue, Routing, RoutingConfig } from "../../src/routing/types";
import { withTable } from "../../src/routing/table";
import * as switches from "../../src/routing/switch";
import * as utils from "../../src/routing/utils";

export { withTable };

const tabled = <R extends Routing | null | undefined>(routing: R): R =>
  routing ? (withTable(routing as Routing) as R) : routing;

/** `switchLocalePath` of `src/routing/switch` on the routing's table. */
export const switchLocalePath = (
  routing: Routing | null,
  pathname: string,
  current: string,
  target: string,
  values?: LocaleParamsValue<string>,
  destOf?: DestOf,
  unprefixed?: readonly string[],
): string =>
  switches.switchLocalePath(tabled(routing), pathname, current, target, values, destOf, unprefixed);

/** `currentPage` of `src/routing/switch` on the routing's table. */
export const currentPage = (
  routing: Routing,
  pathname: string,
  locale: string,
  unprefixed?: readonly string[],
) => switches.currentPage(tabled(routing), pathname, locale, unprefixed);

/** `getCanonicalPathname` of `src/routing/utils` on the routing's table. */
export const getCanonicalPathname = (
  pathname: string,
  routing: Routing,
  preferredLocale?: string,
): string => utils.getCanonicalPathname(pathname, tabled(routing), preferredLocale);

/** The URL string of an href (the router's, `getPathname`'s): `urlOf` on the routing's table. */
export const urlOf = (
  routing: Routing | null | undefined,
  href: Href | UrlObject,
  locale: string,
  op: 0 | 1 | 2 = 0,
  destOf?: DestOf,
): string => utils.urlOf(tabled(routing), href as Href, locale, op, destOf);

/** What `<Link>` hands to Next's link: `linkHref` on the routing's table. */
export const linkHref = (
  routing: Routing | null | undefined,
  href: Href | UrlObject,
  locale: string,
  op: 0 | 1 | 2 = 0,
  destOf?: DestOf,
): string | UrlObject => utils.linkHref(tabled(routing), href, locale, op, destOf);

/**
 * A routing as `withComvi()` writes it into `.comvi/routing.js` (`routingModule`): with its map's
 * table, which the production routing provider reads in place of the map.
 */
export const asData = <C extends RoutingConfig>(config: C): C =>
  config.pathnames && Object.keys(config.pathnames).length
    ? {
        ...config,
        t: browserTable(config.pathnames as PathnamesMap, [...new Set(config.locales)]),
      }
    : config;
