/**
 * `#build/comvi.pathnames` for an app WITHOUT `comvi.pathnames`: the prefix only. No matcher,
 * no name table: a clone's name is derived with the module's naming rule.
 */
import { finishUrl, prefixUse, splitLocalePrefix } from "../_vendor/locale-routing";
import { parseRouteName, routeNameOf } from "./names";
import type { RouteLike, RoutingConfig } from "./names";

const rest = (pathname: string, config: RoutingConfig) =>
  splitLocalePrefix(pathname, config.locales).rest;

export const pageOf = (): undefined => undefined;
export const hasUrl = (): boolean => true;
export const publicPath = (_page: unknown, path: string): string => path;
export const settle = (
  _r: unknown,
  _p: unknown,
  pathname: string,
  localized: string,
  _exact?: boolean,
) => (localized === pathname ? undefined : true);

export function routeNameIn(name: string, locale: string, config: RoutingConfig): string {
  const { source } = parseRouteName(name, config.locales);
  return routeNameOf(
    source,
    locale,
    prefixUse(config.localePrefix, locale === config.defaultLocale) === 1,
  );
}

export const currentPath = (_route: RouteLike, pathname: string, _l: string, c: RoutingConfig) =>
  rest(pathname, c);
export const alternatePath = currentPath;

export function localizeHref(href: string, locale: string, config: RoutingConfig): string {
  const q = href.search(/[?#]/);
  return finishUrl(config, q < 0 ? href : href.slice(0, q), locale) + (q < 0 ? "" : href.slice(q));
}
