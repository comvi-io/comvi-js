/**
 * Conveniences the tests use and no adapter calls (moved out of `src` in the release review's
 * cleanup, so the vendored and inlined core does not carry them).
 */
import {
  domainOf,
  finishUrl,
  pathIn,
  resolveHref,
  type CompiledPathnames,
  type DomainConfig,
  type LocalePrefixes,
  type LocalePrefixMode,
} from "../../src/index";

const trailing = (path: string) => (path.length > 1 && path.endsWith("/") ? "/" : "");

/** The prefix of a path in a mode, without a map or a destination: `finishUrl` for navigation. */
export function prefixPath(
  path: string,
  locale: string,
  defaultLocale: string,
  localePrefix: LocalePrefixMode,
  localePrefixes?: LocalePrefixes,
): string {
  return finishUrl({ defaultLocale, localePrefix, localePrefixes }, path, locale);
}

/**
 * The public prefix-less path of an href in `locale` (`pathIn`: `""` where the page is `false`
 * there or its URL there is another page's); off the map: `path`. Trailing slash kept.
 */
export function toLocalized(
  c: CompiledPathnames | undefined,
  path: string,
  locale: string,
): string {
  const r = c && resolveHref(c, path);
  const p = r && pathIn(c!, r, locale);
  return r ? (p === undefined ? "" : p + trailing(path)) : path;
}

/** The locales and the default a host serves (`selectLocale`'s `scope`); unknown host: undefined. */
export function domainScope(
  domains: readonly DomainConfig[],
  host: string | undefined,
): { defaultLocale: string; locales: readonly string[] } | undefined {
  const d = domainOf(domains, host);
  return d && { defaultLocale: d.defaultLocale, locales: d.locales };
}
