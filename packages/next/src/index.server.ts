/**
 * `@comvi/next`, `react-server` condition: what a Server Component, Route Handler or Server
 * Action resolves. No hook: importing one here fails the build (the export does not exist).
 * `<Link>` and `<I18nClientOptions>` are client components a Server Component renders (client
 * references). The browser plugins throw a clear error when a Server Component calls them.
 * The neutral functions come from `@comvi/core` directly, never through a `"use client"`
 * module (that would make them client references).
 */
import "server-only";

export { createGetI18n } from "./server/getI18n";
export { I18nProvider } from "./server/I18nProvider";
export { I18nClientOptions } from "./client/I18nClientOptions";
export { defineRouting, hasLocale, createGetPathname } from "./routing/defineRouting";
export { getAlternates } from "./routing/alternates";
export { Link } from "./routing/Link";
export { detect, persist, devtools } from "./server/browserOnly";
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
