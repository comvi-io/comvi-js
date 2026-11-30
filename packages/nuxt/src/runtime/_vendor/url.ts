// GENERATED from packages/locale-routing/src/url.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/** Locale prefix strategy shared by all Comvi framework integrations. */
export type LocalePrefixMode = "always" | "as-needed" | "never";

/**
 * Leading-slash normalization, then the locale prefix the mode asks for: the prefix of a
 * path the map already localized (`toLocalized`), or of a path without a map.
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
