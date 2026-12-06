/**
 * `@comvi/next/navigation`, `react-server` condition: what a Server Component resolves. The
 * routed `<I18nProvider>` (`server/RoutedProvider.ts`); `<Link>` and `<LocaleParams>` are client
 * components a Server Component renders (client references); the hooks are stubs that throw
 * what to do (`browserOnly.ts`).
 */
export { I18nProvider } from "./server/RoutedProvider";
export { Link } from "./routing/Link";
export { LocaleParams } from "./routing/LocaleParams";
export { useLocalizedRouter, usePathname, useSwitchLocalePath } from "./server/browserOnly";
