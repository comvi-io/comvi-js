import { ADAPTER_LATER_VALUES, checkRoutingOptions } from "@comvi/locale-routing";

/**
 * The shared schema check of the options (`allowed`: the keys of `defineRouting` or of
 * `createMiddleware`), with what lot D1 implements in this adapter accepted although the shared
 * check still answers `later` for it (core request 1 of the lot D1-Next report: `LATER_KEYS`
 * and `ADAPTER_LATER_VALUES["@comvi/next"]` keep them for the adapter lots).
 * Development and build only (its callers fold it out).
 */
/**
 * Keys lot D1 implements in this adapter that the shared check still answers `later` for (core
 * request 1: `LATER_KEYS` keeps them for the adapter lots).
 */
export const UNLOCKED: readonly string[] = ["localePrefixes"];

export function checkOptions(config: object, allowed: readonly string[]): void {
  const view: Record<string, unknown> = { ...config };
  // checked by its own function (`checkLocalePrefixes`) where the caller validates
  for (const key of UNLOCKED) if (allowed.includes(key)) delete view[key];
  // a mode the core still keeps `later` for this adapter is one of its four: valid here
  const later = (ADAPTER_LATER_VALUES["@comvi/next"] || {}).localePrefix || [];
  if (later.includes(view.localePrefix)) delete view.localePrefix;
  checkRoutingOptions(view, allowed, "@comvi/next");
}
