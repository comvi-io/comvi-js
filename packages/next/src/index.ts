/**

 * `@comvi/next`, default condition: what a Client Component (and its server-side render)
 * resolves. A Server Component resolves `index.server.ts` (the `react-server` condition);
 * `root.ts` declares both for TypeScript, which reads one `types` target.
 *
 * `I18nProvider` here is `@comvi/react`'s `{ i18n }` provider; the server one renders the
 * payload boundary (`client/I18nProvider.tsx`), which no entry exports. The routing-aware
 * client APIs (`<Link>`, the navigation hooks, `<LocaleParams>`, the routed provider) are
 * `@comvi/next/navigation`'s.
 */
export { createI18n, I18nProvider, T, useI18n, useLocale } from "@comvi/react";
export { useFormat } from "@comvi/react/format";
export { I18nClientOptions } from "./client/I18nClientOptions";
export { defineRouting, hasLocale, createGetPathname } from "./routing/defineRouting";
export { getAlternates } from "./routing/alternates";
// Development only (empty in production): `Link`, `LocaleParams` and the navigation hooks
// throw "import from @comvi/next/navigation".
export * from "./routing/tombstones";
export { domains } from "./routing/domains";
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
