/**

 * `@comvi/next`, `react-server` condition: what a Server Component, Route Handler or Server
 * Action resolves. `useI18n()`, `useLocale()` and `<T>` read the request's `getI18n()` call
 * (`server/hooks.ts`); the other hooks are stubs that throw what to do (`browserOnly.ts`).
 * `<I18nClientOptions>` is a client component a Server Component renders (a client reference).
 * Its `I18nProvider` takes no routing: the routed one, `<Link>` and the navigation hooks are
 * `@comvi/next/navigation`'s. The browser plugins throw a clear error when a Server Component calls them.
 * The neutral functions come from `@comvi/core` directly, never through a `"use client"`
 * module (that would make them client references).
 */
export { createGetI18n } from "./server/getI18n";
export { createRedirect } from "./routing/redirect";
export { I18nProvider } from "./server/I18nProvider";
export { I18nClientOptions } from "./client/I18nClientOptions";
export { hasLocale, createGetPathname } from "./routing/defineRouting";
export { defineRouting } from "./routing/defineRouting.server";
export { getAlternates } from "./routing/alternates";
export { domains } from "./routing/domains";
export { detect, persist, devtools, useFormat } from "./server/browserOnly";
// Development only (empty in production): `Link`, `LocaleParams` and the navigation hooks
// throw "import from @comvi/next/navigation".
export * from "./routing/tombstones";
export { T, useI18n, useLocale } from "./server/hooks";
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
