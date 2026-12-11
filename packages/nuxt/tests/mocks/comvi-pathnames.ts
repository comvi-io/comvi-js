import type { PathnamesMap } from "../../src/runtime/_vendor/locale-routing";
import * as withMap from "../../src/runtime/routing/with-map";
import * as noMap from "../../src/runtime/routing/no-map";
import { data, setData } from "./comvi-pathnames-data";

/**
 * Stand-in for `#build/comvi.pathnames` (src/module.ts): `with-map` once a test sets a map,
 * else `no-map`, as the module chooses at build time. Each function calls the current one.
 */
const impl = () => (data.pathnames ? withMap : noMap) as typeof withMap;
export const pageOf = (...a: Parameters<typeof withMap.pageOf>) => impl().pageOf(...a);
export const isMapped = (...a: Parameters<typeof withMap.isMapped>) => impl().isMapped(...a);
export const checkParams = (...a: Parameters<typeof withMap.checkParams>) =>
  impl().checkParams(...a);
export const namedUrl = (...a: Parameters<typeof withMap.namedUrl>) => impl().namedUrl(...a);
export const offPage = (...a: Parameters<typeof withMap.offPage>) => impl().offPage(...a);
export const slugOf = (...a: Parameters<typeof withMap.slugOf>) => impl().slugOf(...a);
export const hasUrl = (...a: Parameters<typeof withMap.hasUrl>) => impl().hasUrl(...a);
export const keepsCookie = (...a: Parameters<typeof withMap.keepsCookie>) =>
  impl().keepsCookie(...a);
export const publicPath = (...a: Parameters<typeof withMap.publicPath>) => impl().publicPath(...a);
export const settle = (...a: Parameters<typeof withMap.settle>) => impl().settle(...a);
export const routeNameIn = (
  name: string,
  locale: string,
  config: Parameters<typeof noMap.routeNameIn>[2],
) => (data.pathnames ? withMap.routeNameIn(name, locale) : noMap.routeNameIn(name, locale, config));
export const routeUrl = (...a: Parameters<typeof withMap.routeUrl>) => impl().routeUrl(...a);
export const alternates = (...a: Parameters<typeof withMap.alternates>) => impl().alternates(...a);
export const localizeHref = (...a: Parameters<typeof withMap.localizeHref>) =>
  impl().localizeHref(...a);
export const compiledMap = () => (data.pathnames ? withMap.compiledMap() : undefined);

/**
 * A test's app: a map (`undefined`: no map) with the locales sharing the unprefixed table and
 * the name table the module would write.
 */
export function setPathnames(
  map: PathnamesMap | undefined,
  options: { unprefixed?: readonly string[]; names?: [string, [string, string, string]][] } = {},
) {
  setData(map, options.unprefixed ?? [], new Map(options.names ?? []));
}
