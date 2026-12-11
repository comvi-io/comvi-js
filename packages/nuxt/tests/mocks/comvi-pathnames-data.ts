import type { PathnamesMap } from "../../src/runtime/_vendor/locale-routing";

/** Stand-in for `#build/comvi.pathnames-data`: live bindings a test sets through `setPathnames`. */
export let pathnames: PathnamesMap = {};
export let unprefixed: readonly string[] = [];
export let names: ReadonlyMap<string, readonly [string, string, string]> = new Map();
export const data: { pathnames?: PathnamesMap } = {};

export function setData(
  map: PathnamesMap | undefined,
  u: readonly string[],
  n: ReadonlyMap<string, readonly [string, string, string]>,
) {
  data.pathnames = map;
  pathnames = map ?? {};
  unprefixed = u;
  names = n;
}
