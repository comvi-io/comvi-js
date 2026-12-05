import type { I18n } from "@comvi/core";
import { core, type Handover } from "@comvi/core/internal";

/** The catalogs object applied last, per instance. */
const last = new WeakMap<I18n, object>();

/**
 * Hands a later server payload's `catalogs` to the instance (SvelteKit's `data` after a client
 * navigation; the first payload goes to `createI18n({ ...options, ...data })`). The shape is
 * `handover()`'s `catalogs`: an object of namespaces, each an object of locales, each a catalog or
 * `null`. Each slot fully
 * replaces the instance's slot: a key it lacks is gone, `{}` is empty, `null` is a load that failed
 * on the server (the fallback renders, and the pair is asked for again only on `i18n.load(ns)` or
 * a switch to its locale). A slot the payload omits is not changed; `add()` stays a patch. A load
 * of a pair in flight is aborted. Applied once per payload object: calling it again with the object
 * applied last changes nothing, even if the object was changed in place since (pass a new object).
 * A missing payload changes nothing. It does not switch the locale: the app calls `setLocale()`.
 */
export const applyHandover = (i18n: I18n, catalogs: Handover["catalogs"]): void => {
  if (!catalogs || last.get(i18n) === catalogs) return;
  // Own keys only: an inherited catalog is never applied.
  for (const n of Object.keys(catalogs))
    for (const l of Object.keys(catalogs[n]!)) core(i18n).f(l, n, catalogs[n]![l]);
  last.set(i18n, catalogs);
};
