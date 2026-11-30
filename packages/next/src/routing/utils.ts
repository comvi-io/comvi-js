import type { UrlObject } from "url";
import {
  resolvePathname,
  slugLocale,
  splitPathAndSuffix,
  stripLocalePrefix as stripLocalePrefixShared,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { RoutingConfig } from "./types";
import { createGetPathname } from "./defineRouting";

const getPathnameCache = new WeakMap<
  Required<RoutingConfig>,
  ReturnType<typeof createGetPathname>
>();

const isExternalHref = (href: string): boolean => {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
};

const isRelativeFragmentOrQuery = (href: string): boolean => {
  return href.startsWith("#") || href.startsWith("?");
};

const normalizePath = (path: string): string => {
  if (!path) return "/";
  return path.startsWith("/") ? path : `/${path}`;
};

/**
 * The locale an unprefixed path names under `localePrefix: "never"`: the one
 * locale whose `pathnames` value it is. A path that is a page's key, or a slug
 * two locales share, names none.
 */
export const getSlugLocale = (
  pathname: string,
  routing: Required<RoutingConfig>,
): string | undefined => slugLocale(normalizePath(pathname), routing.pathnames as PathnamesMap);

/**
 * Re-exported for this package's own routing seam (middleware, hooks) and its
 * tests. Written as an ANNOTATED alias rather than `export { stripLocalePrefix }`
 * because a re-exported imported binding makes tsc name its origin in the
 * emitted `utils.d.ts` — and the shared locale-routing package is
 * workspace-private, so a published declaration may not name it. The type is
 * what keeps the declaration self-contained; the alias itself adds no call frame.
 */
export const stripLocalePrefix: (pathname: string, locales: readonly string[]) => string =
  stripLocalePrefixShared;

export const getCanonicalPathname = (
  pathname: string,
  routing: Required<RoutingConfig>,
  preferredLocale?: string,
): string => {
  // The table of routing contract 2.4 (the shared core), on one encoded form.
  const normalizedPath = normalizePath(pathname);
  return (
    resolvePathname(normalizedPath, preferredLocale ?? "", routing.pathnames as PathnamesMap) ??
    normalizedPath
  );
};

export const localizePathname = (
  pathname: string,
  locale: string,
  routing: Required<RoutingConfig>,
): string => {
  const { pathname: path, suffix } = splitPathAndSuffix(pathname);
  // A leading run of slashes left after the prefix is stripped (`/en//evil.com`
  // on the default locale under `as-needed`, or any locale under `never`)
  // would come back as a protocol-relative `//evil.com`. Collapse the leading
  // run only; interior doubled slashes stay as the input wrote them.
  const basePath = stripLocalePrefix(path, routing.locales).replace(/^\/{2,}/, "/");
  const canonicalPath = getCanonicalPathname(basePath, routing, locale);
  let getPathname = getPathnameCache.get(routing);
  if (!getPathname) {
    getPathname = createGetPathname(routing);
    getPathnameCache.set(routing, getPathname);
  }
  const localized = getPathname({ locale, href: canonicalPath });
  return `${localized}${suffix}`;
};

export const localizeHref = (
  href: string,
  locale: string,
  routing?: Required<RoutingConfig>,
): string => {
  if (isExternalHref(href)) return href;
  if (isRelativeFragmentOrQuery(href)) return href;
  if (!routing) {
    const normalized = normalizePath(href);
    return `/${locale}${normalized === "/" ? "" : normalized}`;
  }
  return localizePathname(href, locale, routing);
};

export const localizeUrlObject = (
  href: UrlObject,
  locale: string,
  routing?: Required<RoutingConfig>,
): UrlObject => {
  if (href.protocol) {
    return href;
  }
  const pathname = typeof href.pathname === "string" ? href.pathname : "/";
  // The same guard `localizeHref` applies. A `//host/path` pathname is a
  // protocol-relative URL, not a path to prefix: without this it came back
  // with a doubled locale prefix (`//de/about` -> `/de//de/about`).
  if (isExternalHref(pathname)) {
    return href;
  }
  if (!routing) {
    const normalized = normalizePath(pathname);
    return {
      ...href,
      pathname: `/${locale}${normalized === "/" ? "" : normalized}`,
    };
  }
  return {
    ...href,
    pathname: localizePathname(pathname, locale, routing),
  };
};
