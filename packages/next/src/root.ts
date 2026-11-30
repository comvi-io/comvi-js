/**
 * The ONE declaration file of the `@comvi/next` root. TypeScript reads a single `types`
 * target (it does not tell a Server Component from a Client Component), so this declares both
 * builds: `index.server.ts` (`react-server`) and `index.ts` (default). A hook imported into a
 * Server Component type-checks and fails at build time; a server function imported into a
 * Client Component likewise.
 *
 * `I18nProvider` differs per build, so its props are a union: the server provider takes the
 * request's instance (`getI18n()`'s `i18n`, a `ServerInstance`) and `routing`; the client one,
 * `@comvi/react`'s, takes any instance and no `routing`. One signature, not two overloads, so
 * `ComponentProps<typeof I18nProvider>` and a wrapper typed with `I18nProviderProps` accept
 * both; the client arm's `routing?: never` rejects a browser instance with `routing` also
 * when it is spread (a spread skips the excess-property check, so it would drop `routing`).
 */
import type { ReactElement } from "react";
import type { I18nProviderProps as ReactI18nProviderProps } from "@comvi/react";
import type { ServerI18nProviderProps } from "./server/I18nProvider";

/** The client provider's props: any instance, no `routing` (that is the server provider's). */
export type ClientI18nProviderProps = ReactI18nProviderProps & { routing?: never };

/** Either provider's props: type a wrapper of `<I18nProvider>` with this. */
export type I18nProviderProps = ServerI18nProviderProps | ClientI18nProviderProps;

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
export { createGetI18n } from "./index.server";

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
export type { Alternates } from "./routing/alternates";
export type { RoutingConfig, Routing, Pathnames, LocalePrefixMode } from "./routing/types";
export type { LocaleCookieConfig, LocaleCookieOptions } from "./middleware/types";
export type { LocalizedLinkProps } from "./routing/Link";
export type {
  LocalizedRouter,
  LocalizedNavigateOptions,
  LocalizedPrefetchOptions,
  NextNavigateOptions,
  NextPrefetchOptions,
} from "./routing/hooks";
export type {
  BoundT,
  TagComponent,
  TComponent,
  UntypedParams,
  UseI18n,
  ProviderCatalogs,
} from "@comvi/react";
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
  Tag,
} from "@comvi/core";
