/**

 * `@comvi/next`, `react-server` condition: what a Server Component, Route Handler or Server
 * Action resolves. A hook or `<T>` here is a stub that throws what to do (`browserOnly.ts`).
 * `<Link>` and `<I18nClientOptions>` are client components a Server Component renders (client
 * references). The browser plugins throw a clear error when a Server Component calls them.
 * The neutral functions come from `@comvi/core` directly, never through a `"use client"`
 * module (that would make them client references).
 */
import { reporter } from "@comvi/core/internal";

export { createGetI18n } from "./server/getI18n";
export { createRedirect } from "./routing/redirect";
export { I18nProvider } from "./server/I18nProvider";
export { I18nClientOptions } from "./client/I18nClientOptions";
export { hasLocale, createGetPathname } from "./routing/defineRouting";
export { defineRouting } from "./routing/defineRouting.server";
export { getAlternates } from "./routing/alternates";
export { Link } from "./routing/Link";
export { LocaleParams } from "./routing/LocaleParams";
export { domains } from "./routing/domains";
export {
  detect,
  persist,
  devtools,
  T,
  useI18n,
  useLocale,
  useFormat,
  useLocalizedRouter,
  usePathname,
  useSwitchLocalePath,
} from "./server/browserOnly";
export { createI18n, negotiate } from "@comvi/core";
export { cdn, api, createCatalogStore } from "@comvi/core/cdn";
export {
  formatNumber,
  formatCurrency,
  formatDate,
  formatDateRange,
  formatRelativeTime,
  formatList,
  displayName,
} from "@comvi/core/format";

// Every report (the core's too) names the package the app installed.
reporter("@comvi/next");
