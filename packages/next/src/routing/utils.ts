import type { UrlObject } from "url";
import {
  compilePathnames,
  formatUrl,
  routingError,
  slugLocale,
  splitPathAndSuffix,
  toCanonical,
  stripLocalePrefix as stripLocalePrefixShared,
  type PathnamesMap,
  type UrlOp,
} from "@comvi/locale-routing";
import type { Routing } from "./types";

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
export const getSlugLocale = (pathname: string, routing: Routing): string | undefined => {
  const compiled = compilePathnames(routing.pathnames as PathnamesMap, false);
  return compiled && slugLocale(compiled, normalizePath(pathname));
};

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
  routing: Routing,
  preferredLocale?: string,
): string => {
  // The table of routing contract 2.4 (the shared core), on one encoded form.
  const normalizedPath = normalizePath(pathname);
  return toCanonical(
    compilePathnames(routing.pathnames as PathnamesMap, false),
    normalizedPath,
    preferredLocale ?? "",
  );
};

/**
 * THE navigation helper (design note D.7): an href the app wrote, as the URL of the page in
 * `locale`. `<Link>`, the router, `getPathname` and `getAlternates` all localize through it.
 * A path the map knows (a key, or a literal value of one page in any locale) becomes the
 * page's path in `locale`; any other path goes as written; then the prefix of the mode (of
 * `routing`, which a switch passes with every locale prefixed), the query and the hash by
 * the operation (`op` 2, SEO: dropped). An external, `?`- or `#`-only href is returned
 * unchanged. A bracketed pathname is a template with `params`: lot C1, `later` until then.
 */
export function hrefOf(routing: Routing, href: string, locale: string, op?: UrlOp): string {
  if (/[[\]]/.test(splitPathAndSuffix(href).pathname)) {
    throw routingError(
      "@comvi/next",
      "later",
      `\`href\` ("${href}")`,
      ": a `[param]` pathname with `params`",
    );
  }
  return formatUrl(
    compilePathnames(routing.pathnames as PathnamesMap, false),
    routing,
    href,
    locale,
    op ? { op } : undefined,
  );
}

export const localizeHref = (href: string, locale: string, routing?: Routing): string => {
  if (isExternalHref(href)) return href;
  if (isRelativeFragmentOrQuery(href)) return href;
  if (!routing) {
    const normalized = normalizePath(href);
    return `/${locale}${normalized === "/" ? "" : normalized}`;
  }
  // A locale prefix the href carries is the app's spelling of a locale, not part of the path:
  // `/en/about` in `de` is `/de/ueber-uns`. A leading run of `/` and `\` left after it is
  // stripped (`/en//evil.com`) is one `/`: the rest is a path of this app, never a
  // protocol-relative URL (design note D.5).
  const { pathname, suffix } = splitPathAndSuffix(href);
  const path = stripLocalePrefix(normalizePath(pathname), routing.locales).replace(/^[/\\]+/, "/");
  return hrefOf(routing, path + suffix, locale);
};

export const localizeUrlObject = (
  href: UrlObject,
  locale: string,
  routing?: Routing,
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
  return { ...href, pathname: localizeHref(pathname, locale, routing) };
};
