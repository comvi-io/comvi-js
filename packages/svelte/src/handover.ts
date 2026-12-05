import type { I18n } from "@comvi/core";
import { core, type Handover } from "@comvi/core/internal";

/**
 * Hands a later server payload's `catalogs` to the instance (SvelteKit's `data` after a client
 * navigation; the first payload goes to `createI18n({ ...options, ...data })`). Each slot fully
 * replaces the instance's slot: a key it lacks is gone, `{}` is empty, `null` is a load that failed
 * on the server (the fallback renders, and the pair is asked for again only on `i18n.load(ns)` or
 * a switch to its locale). A slot the payload omits is not changed; `add()` stays a patch. A load
 * of a pair in flight is aborted. The locale is not switched: `setLocale()` does that.
 */
export const applyHandover = (i18n: I18n, catalogs: Handover["catalogs"]): void => {
  // Own keys only: an inherited catalog is never applied.
  for (const n of Object.keys(catalogs))
    for (const l of Object.keys(catalogs[n]!)) core(i18n).f(l, n, catalogs[n]![l]);
};
