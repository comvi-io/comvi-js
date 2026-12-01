import type { PathnamesMap } from "../../src/runtime/_vendor/locale-routing";

/**
 * Stand-in for the build-time `#build/comvi.pathnames` template (src/module.ts): the map and
 * the route name tables. A test sets them with `setPathnames`; `undefined` is an app without a map.
 */
export let pathnames: PathnamesMap | undefined;
export let unprefixed: readonly string[] = [];
export let names: Record<string, [string, string, string]> = {};
export let routes: Record<string, Record<string, string>> = {};

export function setPathnames(
  map: PathnamesMap | undefined,
  options: {
    unprefixed?: readonly string[];
    names?: Record<string, [string, string, string]>;
    routes?: Record<string, Record<string, string>>;
  } = {},
) {
  pathnames = map;
  unprefixed = options.unprefixed ?? [];
  names = options.names ?? {};
  routes = options.routes ?? {};
}
