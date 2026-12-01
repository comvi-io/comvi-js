/**
 * `#build/comvi.pathnames` for an app WITHOUT `comvi.pathnames`: the prefix only. No matcher,
 * no name table: a clone's name is derived with the module's naming rule.
 */
import {
  collectAlternates,
  finishUrl,
  prefixUse,
  splitLocalePrefix,
  type Alternates,
} from "../_vendor/locale-routing";
import { switchPath } from "../utils/locale-path";
import { parseRouteName, routeNameOf } from "./names";
import type { RouteLike, RoutingConfig } from "./names";

const rest = (pathname: string, config: RoutingConfig) =>
  splitLocalePrefix(pathname, config.locales).rest;

export const pageOf = (): undefined => undefined;
export const hasUrl = (): boolean => true;
export const slugOf = (): undefined => undefined;
/** Never called without a map (`pageOf` answers nothing). */
export const offPage = (): never => {
  throw new Error("[@comvi/nuxt] offPage without comvi.pathnames");
};
export const namedUrl = (): undefined => undefined;
export const checkParams = (): void => {};
export const isMapped = (): boolean => false;
export const publicPath = (_page: unknown, path: string): string => path;
/** One trailing slash is no other URL (routing contract 5.7: never a redirect for a slash alone). */
const bare = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);
export const settle = (
  _r: unknown,
  _p: unknown,
  pathname: string,
  localized: string,
  _exact?: boolean,
) => (bare(localized) === bare(pathname) ? undefined : true);

export function routeNameIn(name: string, locale: string, config: RoutingConfig): string {
  const { source } = parseRouteName(name, config.locales);
  return routeNameOf(
    source,
    locale,
    prefixUse(config.localePrefix, locale === config.defaultLocale) === 1,
  );
}

const switched = (url: string, locale: string, c: RoutingConfig, sw?: boolean) =>
  sw ? switchPath(url, locale, c) : url;

export const routeUrl = (
  _route: RouteLike,
  pathname: string,
  locale: string,
  c: RoutingConfig,
  sw?: boolean,
): string => switched(finishUrl(c, rest(pathname, c), locale), locale, c, sw);

export const alternates = (
  _route: RouteLike,
  pathname: string,
  locale: string,
  c: RoutingConfig,
  langs: boolean,
): Alternates =>
  collectAlternates(c.locales, c.defaultLocale, locale, langs, (l) =>
    finishUrl(c, rest(pathname, c), l, { op: 2 }),
  );

export function localizeHref(href: string, locale: string, c: RoutingConfig, sw?: boolean): string {
  const q = href.search(/[?#]/);
  const url = finishUrl(c, q < 0 ? href : href.slice(0, q), locale) + (q < 0 ? "" : href.slice(q));
  return switched(url, locale, c, sw);
}
