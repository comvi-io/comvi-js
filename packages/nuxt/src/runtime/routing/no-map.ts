/**
 * `#build/comvi.pathnames` for an app WITHOUT `comvi.pathnames`: the prefix only. No matcher,
 * no name table: a clone's name is derived with the module's naming rule.
 */
import {
  collectAlternates,
  finishUrl,
  prefixUse,
  splitLocalePrefix,
  splitPathAndSuffix,
  type Alternates,
} from "../_vendor/locale-routing";
import { urlIn } from "../utils/locale-path";
import { parseRouteName, routeNameOf } from "./names";
import type { RouteLike, RoutingConfig } from "./names";

const rest = (pathname: string, config: RoutingConfig) =>
  splitLocalePrefix(pathname, config.locales, config.localePrefixes).rest;

export const pageOf = (): undefined => undefined;
export const compiledMap = (): undefined => undefined;
export const hasUrl = (): boolean => true;
/** Without a map every page has a URL in every locale: the cookie rule never keeps one. */
export const keepsCookie = (): boolean => false;
export const slugOf = (): undefined => undefined;
/** Never called without a map (`pageOf` answers nothing). */
export const offPage = (): never => {
  throw new Error("[@comvi/nuxt] offPage without comvi.pathnames");
};
export const namedUrl = (): undefined => undefined;
export const checkParams = (): void => {};
export const isMapped = (): boolean => false;
export const publicPath = (_page: unknown, path: string): string => path;
/** One trailing slash is no other URL (never a redirect for a slash alone). */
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

export const routeUrl = (
  _route: RouteLike,
  pathname: string,
  locale: string,
  c: RoutingConfig,
  sw = false,
): string => {
  const at = urlIn(c, sw, locale);
  return finishUrl(at.routing, rest(pathname, c), locale, at.o);
};

/**
 * The core's `pathAlternates` without its domains step unless the app has domains: each locale's
 * SEO URL (`op` 2, on its home with `destOf`), one hreflang per URL through `oneUrl`,
 * which only `#build/comvi.hosts` with domains supplies (an app without them ships none of it).
 */
export const pathOnly = (c: RoutingConfig, path: string, locale: string, langs: boolean) => {
  const out = collectAlternates(c.locales, c.defaultLocale, locale, langs, (l) =>
    finishUrl(c, path, l, { op: 2, dest: c.destOf && c.destOf(l, 2) }),
  );
  return c.oneUrl ? c.oneUrl(out) : out;
};

export const alternates = (
  _route: RouteLike,
  pathname: string,
  locale: string,
  c: RoutingConfig,
  langs: boolean,
): Alternates => pathOnly(c, rest(pathname, c), locale, langs);

export function localizeHref(href: string, locale: string, c: RoutingConfig, sw = false): string {
  // the core's split: the href's end trimmed, a space before `?`/`#` kept in the path
  const { pathname, suffix } = splitPathAndSuffix(href);
  const at = urlIn(c, sw, locale);
  return finishUrl(at.routing, pathname, locale, at.o) + suffix;
}
