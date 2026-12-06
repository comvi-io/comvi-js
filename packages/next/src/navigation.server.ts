/**
 * `@comvi/next/navigation`, `react-server` condition: what a Server Component resolves. The
 * routed `<I18nProvider>` (`server/RoutedProvider.ts`); `<Link>` and the opt-ins `<LocaleParams>`,
 * `<MapCookieRule>` and `<CanonicalPath>` are client components a Server Component renders (client references); the hooks are stubs that throw
 * what to do (`browserOnly.ts`).
 */
export { I18nProvider } from "./server/RoutedProvider";
export { Link } from "./routing/Link";
export { LocaleParams } from "./routing/LocaleParams";
export { MapCookieRule } from "./client/MapCookieRule";
export { CanonicalPath } from "./routing/CanonicalPath";
export { useLocalizedRouter, usePathname, useSwitchLocalePath } from "./server/browserOnly";
