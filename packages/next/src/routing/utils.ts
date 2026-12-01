import type { UrlObject } from "url";
import {
  canonicalOf,
  compilePathnames,
  enabledIn,
  formatUrl,
  pageUrl,
  resolveHref,
  routingError,
  templateRef,
  resolvePath,
  slugLocale,
  splitPathAndSuffix,
  toCanonical,
  stripLocalePrefix as stripLocalePrefixShared,
  type CompiledPathnames,
  type PageRef,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { Href, HrefObject, LocaleParamsValue, Routing } from "./types";

declare const __DEV__: boolean;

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

/** `.` and `..` segments, also percent-encoded, as a URL parser reads them. */
const DOT = /^(?:\.|%2e){1,2}$/i;

/**
 * Remove dot segments from a path the way a URL parser does, so a prefix put in front can
 * never be left by `..` (`/de` + `/../x` would be `/x`).
 */
const withoutDots = (path: string): string => {
  const out: string[] = [];
  const segments = path.split("/");
  for (let i = 1; i < segments.length; i++) {
    const s = segments[i]!;
    if (!DOT.test(s)) out.push(s);
    else if (s.replace(/%2e/gi, ".") === "..") out.pop();
    else if (i === segments.length - 1) out.push("");
  }
  return "/" + out.join("/");
};

/** Development only: the hrefs already warned about (once each). */
const warned = new Set<string>();

/**
 * THE navigation helper (design note D.7): an href the app wrote, as the URL of the page in
 * `locale`. `<Link>`, the router, `getPathname` and `getAlternates` all localize through it,
 * so they agree on every href:
 *
 * - an external URL, a `?`/`#`-only href and a relative path (`about`, `./x`, `../x`) are
 *   returned unchanged: the browser resolves a relative one against the current, already
 *   localized URL (next-intl `isLocalizableHref`, next-intl@4.16.2 `src/shared/utils.tsx`);
 * - a leading configured locale code is the app's spelling of a locale, not a path segment,
 *   and is stripped (`/en/about` in `de` is `/de/ueber-uns`); a leading run of `/` and `\` is
 *   one `/`; dot segments are resolved before the prefix is added;
 * - a path the map knows (a key, or a parameter-less slug of exactly one page in any
 *   locale) becomes the page's path in `locale`; any other path goes as written. A string
 *   href is concrete text: brackets in it are literal characters, never a template;
 * - then the prefix of the mode (of `routing`, which a switch passes with every locale
 *   prefixed), and the query and the hash by the operation (`op` 2, SEO: dropped).
 */
export function hrefOf(
  routing: Routing,
  href: string,
  locale: string,
  op?: 0 | 1 | 2,
  values?: LocaleParamsValue<string>,
): string {
  const written = appPath(routing, href);
  if (!written) return href;
  const { path, suffix, compiled } = written;
  if (__DEV__ && compiled && !resolveHref(compiled, path))
    warnForeignPattern(compiled, routing, path);
  return formatUrl(
    compiled,
    routing,
    path + suffix,
    locale,
    op || values ? { op, values } : undefined,
  );
}

/**
 * A template href (routing contract 5.5): an object whose `pathname` has brackets names the
 * page by its KEY, and `params` (decoded values) fill it, each encoded once per segment.
 * Its URL in `locale`, `""` where the page has none. A pathname that is not a key, or an
 * app without `pathnames`, throws `href_template`; a missing or malformed parameter throws
 * its code. `query` and `hash` follow by the operation (dropped for SEO).
 */
export function templateUrl(
  routing: Routing | null | undefined,
  href: HrefObject,
  locale: string,
  op: 0 | 1 | 2 = 0,
  values?: LocaleParamsValue<string>,
): string {
  const { pathname, suffix } = splitPathAndSuffix(href.pathname);
  const slash = pathname.length > 1 && pathname.endsWith("/");
  const key = slash ? pathname.slice(0, -1) : pathname;
  const compiled = routing && compilePathnames(routing.pathnames as PathnamesMap, false);
  if (!compiled) throw routingError("@comvi/next", "href_template", '`pathname` "' + key + '"');
  const url = pageUrl(compiled, routing!, templateRef(compiled, key, href.params || {}), locale, {
    op,
    values,
    slash,
  });
  return url && url + (op === 2 ? "" : suffix + formatSuffix(href.query, href.hash));
}

/** Is this object href a template: a `pathname` with brackets (routing contract 2.5)? */
export const isTemplate = (href: { pathname?: string | null }): boolean =>
  typeof href.pathname === "string" && href.pathname.includes("[");

/** `?query#hash` of an object href, encoded as Next encodes an object href. */
export function formatSuffix(query: HrefObject["query"], hash: HrefObject["hash"]): string {
  let search = "";
  if (typeof query === "string") search = query.replace(/^\?/, "");
  else if (query)
    search = Object.entries(query)
      .flatMap(([name, value]) =>
        (Array.isArray(value) ? value : [value])
          .filter((v) => v !== undefined && v !== null)
          .map((v) => encodeURIComponent(name) + "=" + encodeURIComponent(String(v))),
      )
      .join("&");
  return (search ? "?" + search : "") + (hash ? (hash[0] === "#" ? hash : "#" + hash) : "");
}

/**
 * Any href a navigation function takes (a string or an object) as the URL string in
 * `locale`: a template through {@link templateUrl}, anything else through the string path.
 */
export function urlOf(
  routing: Routing | null | undefined,
  href: Href,
  locale: string,
  op: 0 | 1 | 2 = 0,
  values?: LocaleParamsValue<string>,
): string {
  if (typeof href !== "string")
    return isTemplate(href)
      ? templateUrl(routing, href as HrefObject, locale, op, values)
      : urlOf(routing, (href.pathname || "") + formatSuffix(href.query, href.hash), locale, op);
  return routing ? hrefOf(routing, href, locale, op, values) : localizeHref(href, locale);
}

/**
 * The app path an href names, as {@link hrefOf} reads it (locale prefix stripped, a leading
 * run of `/` `\` one `/`, dot segments resolved), with the compiled map; `undefined` for an
 * external, `?`/`#`-only or relative href.
 */
function appPath(routing: Routing, href: string) {
  if (isExternalHref(href) || isRelativeFragmentOrQuery(href)) return;
  if (href !== "" && href[0] !== "/" && href[0] !== "\\") return;
  const { pathname, suffix } = splitPathAndSuffix(href);
  const path = withoutDots(
    stripLocalePrefix(normalizePath(pathname), routing.locales).replace(/^[/\\]+/, "/"),
  );
  return { path, suffix, compiled: compilePathnames(routing.pathnames as PathnamesMap, false) };
}

/** The page an href names (a key, or a parameter-less slug of one page), if the map has it. */
export function pageOf(
  routing: Routing,
  href: string,
): { compiled: CompiledPathnames; ref: PageRef } | undefined {
  const written = appPath(routing, href);
  const ref = written && written.compiled && resolveHref(written.compiled, written.path);
  return ref ? { compiled: written.compiled!, ref } : undefined;
}

/**
 * Development only: an href that is another locale's PATTERN path is not read as its page
 * (only a parameter-less slug of one page is); it goes as written and is likely a 404.
 */
function warnForeignPattern(compiled: CompiledPathnames, routing: Routing, path: string) {
  for (const l of routing.locales) {
    const found = resolvePath(compiled, path, l);
    if (found && found.t === 0 && found.via === 1 && !warned.has(path)) {
      warned.add(path);
      console.warn(
        `[@comvi/next] "${path}" is the "${l}" path of the page "${found.key}"; a link reads the page's canonical path ("${canonicalOf(compiled, found)}") and uses any other path as written.`,
      );
      return;
    }
  }
}

export const localizeHref = (
  href: string,
  locale: string,
  routing?: Routing,
  op?: 0 | 1,
): string => {
  if (isExternalHref(href)) return href;
  if (isRelativeFragmentOrQuery(href)) return href;
  if (!routing) {
    const normalized = normalizePath(href);
    return `/${locale}${normalized === "/" ? "" : normalized}`;
  }
  return hrefOf(routing, href, locale, op);
};

export const localizeUrlObject = (
  href: UrlObject,
  locale: string,
  routing?: Routing,
  op?: 0 | 1,
): UrlObject => {
  // An object with an origin is external; one without a pathname keeps the current page
  // (Next resolves a query-only object against it).
  if (href.protocol || href.host || href.hostname || typeof href.pathname !== "string") {
    return href;
  }
  // A template (5.5): its URL replaces the pathname; `params` is not a URL field. Query and
  // hash stay in the object for Next to format.
  if (isTemplate(href)) {
    const { params, ...rest } = href as HrefObject;
    return {
      ...rest,
      pathname: templateUrl(routing, { pathname: href.pathname, params }, locale, op),
    };
  }
  const pathname = href.pathname;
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
  return { ...href, pathname: localizeHref(pathname, locale, routing, op) };
};

/**
 * Development only: an href that has no URL in a locale (`""` from the helper) because its
 * URL there is another page's (core round 3). Once per (href, locale). A locale where the
 * page is `false` (5.3) is the app's own configuration: no warning.
 */
export function warnNoUrl(routing: Routing | null, href: string, locale: string): void {
  if (!__DEV__ || warned.has(`${locale}\n${href}`)) return;
  const page = routing && pageOf(routing, href);
  if (page && !enabledIn(page.compiled, page.ref.key, locale)) return;
  warned.add(`${locale}\n${href}`);
  console.warn(
    `[@comvi/next] "${href}" has no URL in "${locale}": its URL there is another page's. The link is inert and a navigation does nothing.`,
  );
}
