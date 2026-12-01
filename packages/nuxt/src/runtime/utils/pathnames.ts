/**
 * `comvi.pathnames` at runtime: the map and the route name tables the module wrote at build
 * time (`#build/comvi.pathnames`), compiled once per side (the core caches the compiled form
 * per map object). Without a map nothing here compiles anything.
 */
import { pathnames, unprefixed, names, routes } from "#build/comvi.pathnames";
import {
  compilePathnames,
  encodeSegment,
  pathOf,
  splitLocalePrefix,
  type CompiledPathnames,
  type PageRef,
} from "../_vendor/locale-routing";

export { unprefixed };

/** The compiled map, or `undefined` for an app without one. */
export const compiled = (): CompiledPathnames | undefined => compilePathnames(pathnames, true);

/** The page key of a route name (`""` for a page outside the map), from the build-time table. */
export const keyOf = (name: unknown): string | undefined =>
  name === undefined || name === null ? undefined : names[String(name)]?.[1];

/**
 * The route a name names in a locale (design note C.2): the build-time table, read from the
 * end of the name; a name the table does not know is returned as it is.
 */
export function routeNameIn(name: string, locale: string): string {
  const source = names[name]?.[0] ?? name;
  return routes[source]?.[locale] ?? source;
}

interface RouteLike {
  name?: unknown;
  path: string;
  params: Record<string, string | string[] | undefined>;
}

/**
 * The prefix-less path of the route on screen in `locale` (C.5): a page of the map by its
 * identity, the route name and its params (decoded values, encoded once per segment);
 * any other route by its path without the locale prefix. Trailing slash kept.
 */
export function currentPath(
  route: RouteLike,
  pathname: string,
  locale: string,
  locales: readonly string[],
): string {
  const rest = splitLocalePrefix(pathname, locales).rest;
  const c = compiled();
  const key = c && keyOf(route.name);
  if (!key) return rest;
  const captures: Record<string, string | string[]> = {};
  for (const [name, value] of Object.entries(route.params)) {
    if (Array.isArray(value)) {
      if (value.length) captures[name] = value.map(encodeSegment);
    } else if (value) captures[name] = encodeSegment(value);
  }
  const ref: PageRef = { key, captures };
  return pathOf(c, ref, locale)! + (rest.length > 1 && rest.endsWith("/") ? "/" : "");
}
