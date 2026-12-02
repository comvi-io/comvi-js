/**
 * The ONE declaration file of the `@comvi/next` root. TypeScript reads a single `types`
 * target (it does not tell a Server Component from a Client Component), so this declares both
 * builds: `index.server.ts` (`react-server`) and `index.ts` (default). A hook imported into a
 * Server Component type-checks and fails at build time; a server function imported into a
 * Client Component likewise.
 *
 * `I18nProvider` differs per build, so its props are a union: the server provider takes the
 * request's instance (`getI18n()`'s `i18n`, a `ServerInstance`) and `routing`; the client one,
 * `@comvi/react`'s, takes a browser instance (not the request's) and no `routing`. One
 * signature, not two overloads, so `ComponentProps<typeof I18nProvider>` and a wrapper typed
 * with `I18nProviderProps` accept both. The named arms carry exactly their own keys; only the
 * union adds each arm the other's keys as `?: never`, so a spread (which skips the
 * excess-property check) is rejected too: a browser instance with `routing`, the request's
 * instance with `loading` or `suspense`.
 */
import type { ReactElement } from "react";
import type { I18n } from "@comvi/core";
import type { I18nProviderProps as ReactI18nProviderProps } from "@comvi/react";
import type { ServerI18nProviderProps } from "./server/I18nProvider";
import type { ServerInstance } from "./server/getI18n";

/**
 * The request's instance's own mark: a browser instance has none. The client arm requires its
 * absence, so `<I18nProvider i18n={requestInstance} loading>` is the server provider's (which
 * takes no `loading`), not the client one's.
 */
type NotServer = { readonly [K in Exclude<keyof ServerInstance, keyof I18n>]?: never };

/** The client provider's props: a browser instance (not the request's), `loading`, `suspense`. */
export type ClientI18nProviderProps = ReactI18nProviderProps & { i18n: NotServer };

/**
 * Either provider's props: type a wrapper of `<I18nProvider>` with this. Each arm excludes the
 * other's keys, so a spread of the wrong combination does not compile.
 */
export type I18nProviderProps =
  | (ServerI18nProviderProps & { loading?: never; suspense?: never })
  | (ClientI18nProviderProps & { routing?: never });

/**
 * Hands the i18n instance to the components below it. In a Server Component it takes the
 * request's instance (from `getI18n()`) and the `routing`, and hands the browser its catalogs;
 * in a Client Component it takes a browser instance.
 */
export declare const I18nProvider: (props: I18nProviderProps) => ReactElement;
export {
  createI18n,
  T,
  useI18n,
  useLocale,
  useFormat,
  I18nClientOptions,
  defineRouting,
  hasLocale,
  createGetPathname,
  getAlternates,
  Link,
  usePathname,
  useLocalizedRouter,
  useSwitchLocalePath,
  LocaleParams,
  domains,
  negotiate,
  cdn,
  api,
  createCatalogStore,
  detect,
  persist,
  devtools,
  formatNumber,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatRelativeTime,
  formatList,
  displayName,
} from "./index";
export { createGetI18n, createRedirect } from "./index.server";

export type { ServerI18nProviderProps } from "./server/I18nProvider";
export type { I18nClientOptionsProps } from "./client/I18nClientOptions";
export type { BrowserOptions } from "./client/context";
export type {
  GetI18n,
  GetI18nOptions,
  NextI18nOptions,
  ServerI18n,
  ServerInstance,
} from "./server/getI18n";
export type { GetPathnameOptions } from "./routing/defineRouting";
export type { RedirectOptions } from "./routing/redirect";
export type { Alternates, AlternatesOptions } from "./routing/alternates";
export type {
  RoutingConfig,
  Routing,
  Pathnames,
  LocalePrefixMode,
  Register,
  Href,
  LocaleParamsValue,
  DomainConfig,
  RoutingPlugin,
} from "./routing/types";
export type { LocaleCookieConfig, LocaleCookieOptions } from "./middleware/types";
export type { LocalizedLinkProps } from "./routing/Link";
export type { LocaleParamsProps } from "./routing/LocaleParams";
export type {
  LocalizedRouter,
  LocalizedNavigateOptions,
  LocalizedPrefetchOptions,
  NextNavigateOptions,
  NextPrefetchOptions,
} from "./routing/hooks";
export type { BoundT, TagComponent, TComponent, UntypedParams, UseI18n } from "@comvi/react";
export type { Formatters } from "@comvi/react/format";
export type {
  ApiOptions,
  CatalogStore,
  CatalogStoreOptions,
  CdnFallback,
  CdnOptions,
  DetectOptions,
  DetectSource,
  PersistOptions,
  RelativeTimeOptions,
} from "@comvi/react";
export type {
  Catalog,
  CatalogInput,
  I18n,
  I18nError,
  I18nErrorCode,
  I18nOptions,
  Loader,
  OnError,
  Plugin,
  // A generated comvi.d.ts that augments @comvi/next imports Tag from it (typegen).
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
