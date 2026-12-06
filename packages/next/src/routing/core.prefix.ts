import type * as Full from "./core";
import type { Routing } from "./types";

declare const __DEV__: boolean;

/**
 * The routing core of an app without `pathnames`: what `withComvi()` aliases
 * `@comvi/next/routing-core` to in a production browser build whose routing has no map. Such a
 * routing carries no table (`withComvi()` writes `t` only for a non-empty map), and the full
 * core (`./core`) answers every map question of the seam with "not the map's" there: this
 * module is those answers alone, so a prefix-only app ships no template matching, ranking or
 * parameter encoding. The prefix rules, the switch, the cookie and `usePathname` stay in
 * `./utils`, `./switch` and `./context`, shared. The oracle (`tests/core-prefix-oracle.test.ts`)
 * holds the two equal on every prefix-only input.
 *
 * A routing WITH a table or a non-empty `pathnames` given to this core (a second, mapped
 * `defineRouting()` used in a Client Component of a prefix-only app) cannot be answered here:
 * every answer that reads a routing throws `COMVI_PREFIX_CORE_TABLE` rather than a prefix-only
 * URL the server, on the full core, would not render.
 */

const none = (routing?: Routing | null): undefined => {
  if (
    routing &&
    ((routing as { t?: unknown }).t !== undefined ||
      (routing.pathnames && Object.keys(routing.pathnames).length))
  )
    throw new Error(
      __DEV__
        ? "[@comvi/next] COMVI_PREFIX_CORE_TABLE: this browser build has the prefix-only routing core (withComvi() selected it: the app's routing has no `pathnames`), and a routing with `pathnames` was used in the browser. Give the app's routing file those `pathnames` (the browser then takes the full core), or use the mapped routing on the server only."
        : "[@comvi/next] COMVI_PREFIX_CORE_TABLE",
    );
};

/** No table (a routing without `pathnames`). */
export const tableOf: typeof Full.tableOf = none;
/** No table: the path itself. */
export const toCanonical: typeof Full.toCanonical = (_c, path) => path;
/** No table: no template href is the map's. */
export const templateHref: typeof Full.templateHref = none;
/** No table: no path is the map's. */
export const matchHref: typeof Full.matchHref = none;
/** No table: no path is another locale's page. */
export const foreignPage: typeof Full.foreignPage = none;
/** No table: no href names a page of the map. */
export const hrefPage: typeof Full.hrefPage = none;
/** No table: a path is no page. */
export const pageAt: typeof Full.pageAt = (routing) => ({
  compiled: none(routing),
  ref: undefined,
});
/** Only ever called with a page (`pageAt`'s `ref`), which this core never gives. */
export const pageUrl: typeof Full.pageUrl = () => "";
/** Only ever called with a table and a page, which this core never gives. */
export const localizedRef: typeof Full.localizedRef = (_c, ref) => ref;
/** No table: every landing records its locale (`<MapCookieRule>`, shipped where the app renders it). */
export const recordsLocale: typeof Full.recordsLocale = () => true;
/** Only ever called with a table, which this core never gives. */
export const usableValues: typeof Full.usableValues = (_c, _ref, values) => ({
  values,
  bad: new Set(),
});
