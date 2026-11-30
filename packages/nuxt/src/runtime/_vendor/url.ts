// GENERATED from packages/locale-routing/src/url.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import { lookupPathname, type PathnamesMap } from "./pathnames";

/** Locale prefix strategy shared by all Comvi framework integrations. */
export type LocalePrefixMode = "always" | "as-needed" | "never";

/** Options for {@link buildLocalizedPath}. */
export interface BuildLocalizedPathOptions {
  /** Default locale code (left unprefixed in `"as-needed"` mode). */
  defaultLocale: string;
  localePrefix: LocalePrefixMode;
  /**
   * Optional canonical-path → per-locale slug map. Looked up by the exact
   * `path` argument first; if that misses, by the same path with duplicate
   * slashes collapsed and a single trailing slash split off, so `"/about/"`
   * and `"//about"` still find `"/about"`'s slug. A leading slash is never
   * added for the lookup (`"about"` is not `"/about"`).
   */
  pathnames?: PathnamesMap;
}

/**
 * Build a localized path: optional pathnames-map slug lookup, leading-slash
 * normalization, then locale prefixing per {@link LocalePrefixMode}.
 *
 * Trailing slashes are preserved on non-root paths; the prefixed root is
 * always `/{locale}` (no trailing slash).
 *
 * @param path - Clean canonical path (without locale prefix)
 */
export function buildLocalizedPath(
  path: string,
  locale: string,
  options: BuildLocalizedPathOptions,
): string {
  const { defaultLocale, localePrefix, pathnames } = options;
  const mapped = (pathnames && lookupPathname(path, locale, pathnames)) ?? path;
  return prefixPath(mapped, locale, defaultLocale, localePrefix);
}

/**
 * {@link buildLocalizedPath} without a `pathnames` map: leading-slash normalization, then
 * the locale prefix the mode asks for. For an adapter without a map, which then ships
 * none of the map's code.
 */
export function prefixPath(
  path: string,
  locale: string,
  defaultLocale: string,
  localePrefix: LocalePrefixMode,
): string {
  const normalizedPath = path === "" || path.startsWith("/") ? path || "/" : `/${path}`;
  const needsPrefix =
    localePrefix === "always" || (localePrefix === "as-needed" && locale !== defaultLocale);
  if (!needsPrefix) return normalizedPath;
  return normalizedPath === "/" ? `/${locale}` : `/${locale}${normalizedPath}`;
}
