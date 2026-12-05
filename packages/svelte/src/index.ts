/**
 * @comvi/svelte — the Svelte 5 binding of the 0.8 core: `setI18n()`, `useI18n()`,
 * `<T>`, `handover()` for a server render and `applyHandover()` for a later payload.
 * `createI18n` is re-exported, so a Svelte app imports one package; `@comvi/svelte/format` adds
 * `useFormat()`.
 */
import type { TComponent } from "./binding";
import TComponentImpl from "./T.svelte";

export { createI18n } from "@comvi/core";
export { handover } from "@comvi/core/internal";
export { applyHandover } from "./handover";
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
export { setI18n } from "./context.svelte.js";
export { useI18n } from "./binding";

/**
 * Renders one message; params are props. A tag renders through its entry in `components`
 * (`components={{ b: "strong" }}`, nested tags render too), else a snippet of its name
 * (`{#snippet link(children)}<a href="/terms">{children}</a>{/snippet}`, `children` the tag's
 * text), else as text; an entry that is `undefined` leaves the tag to the next. `<T>` takes no
 * handler: a function prop is a snippet. Every prop but `i18nKey`, `components` and the per-call
 * options `ns`, `locale` and `markers` is a message param. `ns` is explicit: `<T>` never takes
 * the namespace of a `useI18n(ns)` above it; `useI18n(ns).T` is the bound one. `<T>` reads only:
 * `useI18n("account")` in the component (or `i18n.load`, the `namespaces` option) loads it.
 * `markers={false}` opts the message out of an in-context editor session.
 */
export const T = TComponentImpl as unknown as TComponent;

export type {
  BoundT,
  Children,
  TagComponent,
  TagSnippet,
  TComponent,
  UntypedParams,
  UseI18n,
} from "./binding";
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
  Catalog,
  I18n,
  I18nError,
  I18nErrorCode,
  I18nOptions,
  CatalogInput,
  Loader,
  OnError,
  Plugin,
  // A generated comvi.d.ts that augments @comvi/svelte imports Tag from it (typegen v2).
  Catalogs,
  // A wrapper hook's namespace parameter: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`.
  NsArg,
  Tag,
  // A key or its params: the core's own. A wrapper's `t` is `UseI18n<"shop">["t"]`.
  KeysOf,
  ParamsFor,
} from "@comvi/core";
