import { browserTable, type PathnamesMap } from "@comvi/locale-routing";
import { tableOf, type Table } from "./core";
import type { Routing } from "./types";

declare const __DEV__: boolean;

/** The table of each `pathnames` object (per list of locales), computed once. */
const tables = new WeakMap<object, Map<string, Table | undefined>>();

/**
 * The routing with its table (`t`): the one it carries (`withComvi()`'s data), else the
 * engine's `browserTable` of its map, computed once per map object. The server helpers
 * (`getPathname`, `redirect`) and the development browser build read the map this way; the
 * production browser reads the generated data only.
 */
export function withTable<R extends Routing>(routing: R): R {
  const map = routing.pathnames;
  if (tableOf(routing) || !map || !Object.keys(map).length) return routing;
  let byLocales = tables.get(map);
  if (!byLocales) tables.set(map, (byLocales = new Map()));
  const id = routing.locales.join("\n");
  if (!byLocales.has(id)) byLocales.set(id, browserTable(map as PathnamesMap, routing.locales));
  const out = { ...routing, t: byLocales.get(id) };
  return __DEV__ ? Object.freeze(out) : out;
}
