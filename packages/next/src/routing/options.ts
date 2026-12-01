import { ADAPTER_LATER_VALUES, checkRoutingOptions } from "@comvi/locale-routing";

/**
 * The shared schema check of the options (`allowed`: the keys of `defineRouting` or of
 * `createMiddleware`), with what lot D1 implements in this adapter accepted although the shared
 * check still answers `later` for it (core request 1 of the lot D1-Next report:
 * `ADAPTER_LATER_VALUES["@comvi/next"]` keeps `prefix_and_default` for the adapter lots).
 * Development and build only (its callers fold it out).
 */
export function checkOptions(config: object, allowed: readonly string[]): void {
  const view: Record<string, unknown> = { ...config };
  // a mode the core still keeps `later` for this adapter is one of its four: valid here
  const later = (ADAPTER_LATER_VALUES["@comvi/next"] || {}).localePrefix || [];
  if (later.includes(view.localePrefix)) delete view.localePrefix;
  checkRoutingOptions(view, allowed, "@comvi/next");
}
