/**
 * `@comvi/next/navigation`, default condition: what a Client Component (and its server-side
 * render) resolves. The routing-aware client APIs: `<Link>` and the navigation hooks, which read
 * the routing provider the routed `<I18nProvider>` renders. The opt-ins are
 * `@comvi/next/navigation/extras`'s (`navigationExtras.ts`). `navigation.server.ts` is the
 * `react-server` build; `navigationRoot.ts` declares both.
 */
export { Link } from "./routing/Link";
export { usePathname, useLocalizedRouter, useSwitchLocalePath } from "./routing/hooks";
// Development only (empty in production): `CanonicalPath`, `MapCookieRule` and `LocaleParams`
// throw where to import them from.
export * from "./routing/navTombstones";

declare const __DEV__: boolean;

/**
 * The routed `<I18nProvider>` is a Server Component: it reads the request's instance. A Client
 * Component that renders it gets this error.
 */
export function I18nProvider(): never {
  throw new Error(
    __DEV__
      ? '[@comvi/next] The <I18nProvider> of @comvi/next/navigation is a Server Component: render it from a layout (a Server Component) with getI18n()\'s `i18n` and the `routing`, not from a "use client" module'
      : "[@comvi/next] COMVI_ROUTED_PROVIDER_CLIENT",
  );
}
