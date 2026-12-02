/**
 * @comvi/vue — the Vue binding of the 0.8 core (design §3.5): `createI18n()` (a Vue plugin:
 * `app.use(i18n)`), `useI18n()`, `<T>`, the global `$t`, and `handover()` for a server
 * render. `@comvi/vue/format` adds `useFormat()`.
 */
import type { UseI18n } from "./binding";

export { createI18n, useI18n } from "./binding";
export { T } from "./T";
export { handover } from "@comvi/core/internal";
// What an app needs beside the binding, so it imports this one package: the loaders, locale
// detection and persistence, the devtools hook, the formatters. Re-exports of core's own
// functions (no copy); an app that does not use one carries none of its code.
export { negotiate } from "@comvi/core";
export { cdn, api, createCatalogStore } from "@comvi/core/cdn";
export { detect, persist } from "@comvi/core/plugins";
export { devtools } from "@comvi/core/devtools";
export {
  formatNumber,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatRelativeTime,
  formatList,
  displayName,
} from "@comvi/core/format";
export type { Handover } from "@comvi/core/internal";
export type {
  ApiOptions,
  CatalogStore,
  CatalogStoreOptions,
  CdnFallback,
  CdnOptions,
} from "@comvi/core/cdn";
export type { DetectOptions, DetectSource, PersistOptions } from "@comvi/core/plugins";
export type { RelativeTimeOptions } from "@comvi/core/format";
export type {
  BoundT,
  Children,
  TagComponent,
  TagSlotProps,
  TComponent,
  UntypedParams,
  UseI18n,
  VueI18n,
} from "./binding";
export type {
  Catalog,
  I18n,
  I18nError,
  I18nErrorCode,
  I18nOptions,
  CatalogInput,
  Loader,
  OnError,
  Plugin,
  // A generated comvi.d.ts that augments @comvi/vue imports Tag from it (typegen v2).
  Catalogs,
  // A wrapper hook's namespace parameter: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`.
  NsArg,
  Tag,
  // A wrapper's `t` (`TranslateFn<"shop">`), a key or its params, a rich part: the core's own.
  KeysOf,
  ParamsFor,
  RichParts,
  TranslateFn,
} from "@comvi/core";

declare module "vue" {
  interface ComponentCustomProperties {
    /** `t()` of the app's instance in the default namespace, in every template. */
    $t: UseI18n["t"];
  }
}
