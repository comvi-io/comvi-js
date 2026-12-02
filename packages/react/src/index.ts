/**
 * @comvi/react — the React binding of the 0.8 core: `<I18nProvider>`,
 * `useI18n()`, `useLocale()`, `<T>`. `createI18n`, the loaders, the plugins, the
 * formatters and `handover()` are re-exported, so a React app imports one package;
 * `@comvi/react/format` adds `useFormat()`.
 */
export { createI18n } from "@comvi/core";
export { handover } from "@comvi/core/ssr";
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
export { I18nProvider, T, useI18n, useLocale } from "./binding";
export { I18nHandover } from "./handover";
export type { HandoverCatalogs, I18nHandoverProps } from "./handover";
export type { Handover } from "@comvi/core/ssr";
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
  I18nProviderProps,
  TagComponent,
  TComponent,
  UntypedParams,
  UseI18n,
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
  // A generated comvi.d.ts that augments @comvi/react imports Tag from it (typegen v2).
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
