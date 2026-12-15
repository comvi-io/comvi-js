import { useRoute, useRouter } from "#app";
import { offMapPath, useCurrentParams, useMadeLinks } from "./useLocaleParams";
import { switchPath } from "../utils/locale-path";
import { useLocale } from "../utils/locale";
import type { RouteLocationRaw } from "vue-router";
import {
  extractLocaleFromPath,
  stripLocalePrefix,
  allowedUrl,
  isExternalTarget,
  isQueryOrFragmentOnly,
} from "../utils/locale-path";
import { isMapped, routeNameIn, localizeHref, namedUrl, routeUrl } from "#build/comvi.pathnames";
import type { RouteLike } from "../routing/names";
import { useRouting } from "../utils/routing";
import { routing as baked } from "#build/comvi.routing";

type QueryValue = string | number | boolean | null | undefined;
type QueryRecord = Record<string, QueryValue | QueryValue[]>;

const toQueryString = (query: QueryRecord | undefined): string => {
  if (!query) {
    return "";
  }

  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== null && item !== undefined) {
          params.append(key, String(item));
        }
      }
      continue;
    }

    if (value !== null && value !== undefined) {
      params.append(key, String(value));
    }
  }

  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
};

/**
 * The path the CALLER wrote, if they wrote one at all — the string form, or a
 * route object's own `path`. A named route resolves through the router by name,
 * and a route object carrying only `query`/`hash` is a vue-router location
 * relative to the route the user is on, so neither has a caller-written path
 * for the external/pathless guard to judge.
 *
 * This is where the string and the object form deliberately part company, and
 * the difference is the caller's own semantics, not an oversight:
 *
 * - A pathless STRING (`"?tab=billing"`, `"#details"`) is returned untouched.
 *   The browser resolves it against the current, already localized document
 *   URL, so there is nothing to rewrite — next's `localizeHref` does the same.
 * - A pathless OBJECT (`{ query: { tab: "billing" } }`) goes to the router,
 *   which resolves it against the current route, and the result is localized:
 *   `/en/pricing` + `{ query: { a: "b" } }` with locale `de` gives
 *   `/de/pricing?a=b`. That is what a vue-router location means. Next's
 *   `localizeUrlObject` would answer `/de` here because it defaults a missing
 *   pathname to `/`; matching it would silently drop the page the caller is on,
 *   so this composable does NOT follow next on the object form.
 */
const rawTargetPath = (target: RouteLocationRaw): string | undefined => {
  if (typeof target === "string") {
    return target;
  }
  if (typeof target === "object" && target !== null) {
    if ("name" in target && target.name) {
      return undefined;
    }
    if ("path" in target && typeof target.path === "string") {
      return target.path;
    }
  }
  return undefined;
};

/**
 * Write a route object's `query` and `hash` onto a target the router never got
 * to see. Assembled in URL order — query before fragment — so an external
 * target keeps the shape the caller would have written by hand:
 *
 * - a query joins one the target already carries with `&` rather than opening a
 *   second `?`;
 * - a fragment the target already carries wins, and `hash` is dropped rather
 *   than appended as a second `#`.
 */
const appendQueryAndHash = (
  target: string,
  location: { query?: unknown; hash?: unknown },
): string => {
  const fragmentIndex = target.indexOf("#");
  const base = fragmentIndex === -1 ? target : target.slice(0, fragmentIndex);
  const ownFragment = fragmentIndex === -1 ? "" : target.slice(fragmentIndex);

  const query = toQueryString(location.query as QueryRecord | undefined);
  const queryString = query && base.includes("?") ? `&${query.slice(1)}` : query;

  const hash = typeof location.hash === "string" ? location.hash : "";
  const fragment = ownFragment || (hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "");

  return `${base}${queryString}${fragment}`;
};

/**
 * Composable to get locale-prefixed paths.
 *
 * @example
 * ```vue
 * <script setup>
 * const localePath = useLocalePath()
 * </script>
 *
 * <template>
 *   <NuxtLink :to="localePath('/about')">About</NuxtLink>
 *   <NuxtLink :to="localePath('/contact', 'de')">Kontakt (DE)</NuxtLink>
 * </template>
 * ```
 */
export function useLocalePath() {
  const url = useLocaleUrl();
  return (path: RouteLocationRaw, locale?: string): string => url(path, locale);
}

/**
 * `useLocalePath()`'s function with one more argument, for `<NuxtLinkLocale>` (not
 * auto-imported): `sw`, a named switch to `locale` (its prefix named in every mode; a page
 * outside i18n has none).
 */
export function useLocaleUrl() {
  const { locales, defaultLocale, localePrefixes } = baked;
  const current = useLocale();
  const router = useRouter();
  const route = useRoute();
  const currentParams = useCurrentParams();

  const settings = useRouting().routing;

  /**
   * @param locale - defaults to the current locale; one outside `locales` has no URL (`""`).
   * A URL that leaves the site or has a blocked scheme (`allowedUrl`) has none either.
   */
  const made = useMadeLinks();

  function localePath(path: RouteLocationRaw, locale?: string, sw = false): string {
    const make = () => {
      const url = build(path, locale, sw);
      return url && allowedUrl(url) ? url : "";
    };
    // A switch link may be the page on screen: made again from its final values on the server.
    return sw ? made(make(), make) : make();
  }

  function build(path: RouteLocationRaw, locale?: string, sw = false): string {
    // `""` is "no URL" everywhere (a helper's answer for a locale a page has none in); the
    // root is written "/" (as in `@comvi/next`).
    if (
      path === "" ||
      (typeof path === "object" && path !== null && "path" in path && path.path === "")
    )
      return "";
    const targetLocale = locale || current.value || defaultLocale;
    // A locale outside `comvi.locales` has no URL (a link built from it is inert).
    if (!locales.includes(targetLocale)) {
      if (import.meta.dev)
        console.warn(
          `[@comvi/nuxt] localePath called with invalid locale "${targetLocale}". Available locales: ${locales.join(", ")}`,
        );
      return "";
    }

    // Only an app-internal path is localized, and the check runs BEFORE the
    // router: vue-router resolves `{ path: "https://example.com/a" }` as a
    // RELATIVE path against the current route, so waiting for `fullPath` meant
    // judging `/en/https://example.com/a` — already mangled, and handing that
    // back verbatim. An external URL, a protocol-relative host and a bare
    // `?query` / `#fragment` are returned as the caller wrote them; a route
    // object's `query`/`hash` are written onto the target here, since the
    // router never gets to append them.
    // A switch link to the page on screen names each locale's own slug (`useLocaleParams`).
    const now = sw ? { route, values: currentParams(route) } : undefined;
    const written = rawTargetPath(path);
    // the written target by the same rule as the URL (`localePath`): ` //host` has none
    if (written !== undefined && !allowedUrl(written)) return "";
    if (written !== undefined && (isExternalTarget(written) || isQueryOrFragmentOnly(written))) {
      return typeof path === "string" ? written : appendQueryAndHash(written, path);
    }

    let resolvedPath = path;

    // A switch link to the page on screen when it is off the map and set values: its values
    // merged over its params through the router, as `useSwitchLocalePath()`.
    if (now?.values && !isMapped(route)) {
      const nameOf = (n: unknown) => routeNameIn(String(n), targetLocale, settings);
      const same =
        typeof path === "string"
          ? path === route.path || path === route.fullPath
          : !!path &&
            "name" in path &&
            !!path.name &&
            nameOf(path.name) === nameOf(route.name) &&
            JSON.stringify(("params" in path && path.params) || {}) ===
              JSON.stringify(route.params);
      const off =
        same &&
        offMapPath(router, route, targetLocale, now.values, settings, (n, l) =>
          routeNameIn(n, l, settings),
        );
      if (typeof off === "string") {
        if (!off) return "";
        // the target's own query and fragment
        const q = typeof path === "string" ? path.search(/[?#]/) : -1;
        return switchPath(
          typeof path === "string"
            ? off + (q < 0 ? "" : path.slice(q))
            : appendQueryAndHash(off, path),
          targetLocale,
          settings,
        );
      }
    }

    // A named route: the route of the same page in the target locale (the module's name
    // table, a name read from its end), and its URL from the page's identity, never by
    // reading the router's localized path back through the map.
    if (typeof path === "object" && path !== null && "name" in path && path.name) {
      // A page of `comvi.pathnames`: the template form `{ name, params }` through the core's
      // encoder, its errors the core's; the URL from the page's identity.
      const named = namedUrl(
        String(path.name),
        ("params" in path && path.params ? path.params : {}) as Record<string, string>,
        targetLocale,
        settings,
        sw,
        now,
      );
      if (named !== undefined) return named && appendQueryAndHash(named, path);
      resolvedPath = {
        ...path,
        name: routeNameIn(String(path.name), targetLocale, settings),
      };
      try {
        const route = router.resolve(resolvedPath);
        const q = route.fullPath.search(/[?#]/);
        const url = routeUrl(route as unknown as RouteLike, route.path, targetLocale, settings, sw);
        // No URL in that locale: "" as `formatUrl` answers.
        return url && url + (q < 0 ? "" : route.fullPath.slice(q));
      } catch (error) {
        // No route of that name, or a required parameter missing: no URL, as for a page of
        // the map (a link built from it is inert, not a working-looking 404).
        if (import.meta.dev)
          console.error(
            `[@comvi/nuxt] localePath: the route ${JSON.stringify(String(path.name))} has no URL in "${targetLocale}" (${(error as Error).message}).`,
          );
        return "";
      }
    }

    let fullPath = "/";
    try {
      fullPath =
        typeof resolvedPath === "string"
          ? resolvedPath
          : router.resolve(resolvedPath).fullPath || "/";
    } catch {
      if (typeof path === "object" && "path" in path && path.path) fullPath = path.path;
    }

    // The path without a locale prefix, then the core's URL stages: a page
    // of `comvi.pathnames` (the canonical form or any locale's literal) becomes its path in
    // the target locale; the prefix by mode. A leading run of `/` and `\` left by prefix
    // stripping (`/en//evil.com`) becomes one `/` in `finishUrl`; interior doubled slashes
    // stay as the caller wrote them, as in next's `localizePathname`.
    const q = fullPath.search(/[?#]/);
    const pathname = q < 0 ? fullPath : fullPath.slice(0, q);
    const absolute = pathname.startsWith("/") ? pathname : `/${pathname}`;
    const cleanPath = stripLocalePrefix(absolute, locales, localePrefixes).replace(/^[/\\]+/, "/");
    return localizeHref(
      cleanPath + (q < 0 ? "" : fullPath.slice(q)),
      targetLocale,
      settings,
      sw,
      now,
      // the locale whose prefix the path was written with: its page is read there first
      extractLocaleFromPath(absolute, locales, localePrefixes),
    );
  }

  return localePath;
}
