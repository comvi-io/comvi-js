/**
 * `@comvi/next/navigation`, `react-server` condition: what a Server Component resolves. The
 * routed `<I18nProvider>` (`server/RoutedProvider.ts`); `<Link>` is a client component a Server
 * Component renders (a client reference); the hooks are stubs that throw what to do
 * (`browserOnly.ts`). No opt-in here: they are `@comvi/next/navigation/extras`'s, so a webpack
 * build follows their client references only from an app that imports them.
 */
export { I18nProvider } from "./server/RoutedProvider";
export { Link } from "./routing/Link";
export { useLocalizedRouter, usePathname, useSwitchLocalePath } from "./server/browserOnly";
// Development only (empty in production), as in `navigation.ts`.
export * from "./routing/navTombstones";
