---
"@comvi/next": minor
---

**BREAKING** — `@comvi/next`: locale routing's browser side moves to `@comvi/next/navigation`. It exports the routed `<I18nProvider i18n routing>`, `<Link>`, `<LocaleParams>`, `usePathname`, `useLocalizedRouter`, `useSwitchLocalePath` and their types (`RoutedI18nProviderProps`, `LocalizedLinkProps`, `LocaleParamsProps`, the `LocalizedRouter` types). The root `@comvi/next` no longer exports them: in a development build, importing one from the root and using it throws an error that names `@comvi/next/navigation`; a production build has no such export. The `<I18nProvider>` of the root takes no `routing`: a development build throws `COMVI_ROUTED_PROVIDER`. The routed provider is a Server Component: rendered from a `"use client"` module it throws.

With locale routing, `next.config` needs `withComvi()` from `@comvi/next/plugin`. It evaluates the routing file (`i18n/routing.ts` or `src/i18n/routing.ts`; another file is `withComvi({ routing: "./path.ts" })`) in a Node child process and writes `.comvi/routing.js`, the routing the browser reads, rewritten only when its content changes and, under `next dev`, whenever the routing file changes. The routing file must run in plain Node: it imports `@comvi/next` and the app's own files by relative path, without a path alias. Without `withComvi()`, the routed provider fails with `COMVI_ROUTING_PLUGIN`. The page payload carries no routing: only the request's data (with `domains`, the destinations of the request's domain).

A page that renders the root's `<I18nProvider>` ships no routing code to the browser: the server provider no longer pulls the routing's client modules into the page.
