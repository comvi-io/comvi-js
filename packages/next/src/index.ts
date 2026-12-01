/**

 * `@comvi/next`, default condition: what a Client Component (and its server-side render)
 * resolves. A Server Component resolves `index.server.ts` (the `react-server` condition);
 * `root.ts` declares both for TypeScript, which reads one `types` target.
 *
 * `I18nProvider` here is `@comvi/react`'s `{ i18n }` provider; the server one renders the
 * payload boundary (`client/I18nProvider.tsx`), which no entry exports.
 */
import { reporter } from "@comvi/core/internal";

export { createI18n, I18nProvider, T, useI18n, useLocale } from "@comvi/react";
export { useFormat } from "@comvi/react/format";
export { I18nClientOptions } from "./client/I18nClientOptions";
export { defineRouting, hasLocale, createGetPathname } from "./routing/defineRouting";
export { getAlternates } from "./routing/alternates";
export { Link } from "./routing/Link";
export { usePathname, useLocalizedRouter, useSwitchLocalePath } from "./routing/hooks";
export { LocaleParams } from "./routing/LocaleParams";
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

// Every report (the core's too) names the package the app installed.
reporter("@comvi/next");
