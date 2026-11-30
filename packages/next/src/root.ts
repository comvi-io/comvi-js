/**
 * The ONE declaration file of the `@comvi/next` root. TypeScript reads a single `types`
 * target (it does not tell a Server Component from a Client Component), so this declares both
 * builds: `index.server.ts` (`react-server`) and `index.ts` (default). A hook imported into a
 * Server Component type-checks and fails at build time; a server function imported into a
 * Client Component likewise.
 *
 * `I18nProvider` differs per build, so it is declared as two overloads: the server provider
 * takes the request's instance (`getI18n()`'s `i18n`, a `ServerInstance`) and `routing`; the
 * client one, `@comvi/react`'s, takes any instance and no `routing`.
 */
import type { ReactElement } from "react";
import type { I18nProviderProps } from "@comvi/react";
import type { ServerI18nProviderProps } from "./server/I18nProvider";

export declare const I18nProvider: {
  (props: ServerI18nProviderProps): ReactElement;
  (props: I18nProviderProps): ReactElement;
};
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

export type { I18nProviderProps } from "@comvi/react";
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
export type { RoutingConfig, LocalePrefixMode } from "./routing/types";
export type { LocaleCookieConfig, LocaleCookieOptions } from "./middleware/types";
export type { LocalizedLinkProps } from "./routing/Link";
export type { LocalizedRouter } from "./routing/hooks";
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
