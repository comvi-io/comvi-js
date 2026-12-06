/**
 * The ONE declaration file of `@comvi/next/navigation`, as `root.ts` is the root's: it declares
 * both builds, `navigation.server.ts` (`react-server`) and `navigation.ts` (default). The routed
 * `<I18nProvider>` is the server build's: a Server Component renders it with the request's
 * instance and the routing.
 */
import type { ReactElement } from "react";
import type { RoutedI18nProviderProps } from "./server/RoutedProvider";

/**
 * Hands the request's instance and the locale routing to the components below it: `<Link>`
 * and the navigation hooks read the routing. A Server Component (a layout) renders it with
 * `getI18n()`'s `i18n` and the `routing` of `defineRouting()`. Needs `withComvi()` in
 * next.config, which generates the routing the browser reads.
 */
export declare const I18nProvider: (props: RoutedI18nProviderProps) => ReactElement;
export {
  Link,
  usePathname,
  useLocalizedRouter,
  useSwitchLocalePath,
  LocaleParams,
  MapCookieRule,
  CanonicalPath,
} from "./navigation";

export type { RoutedI18nProviderProps } from "./server/RoutedProvider";
export type { LocalizedLinkProps } from "./routing/Link";
export type { LocaleParamsProps } from "./routing/LocaleParams";
export type {
  LocalizedRouter,
  LocalizedNavigateOptions,
  LocalizedPrefetchOptions,
} from "./routing/hooks";
