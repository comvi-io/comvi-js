---
"@comvi/next": minor
---

**BREAKING:** `@comvi/next` 0.8.0 is rebuilt on the 0.8 core and `@comvi/react`, for the App Router only. An app installs `@comvi/next` alone, and locale routing gets new defaults. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvinext) for every removed name.

**Breaking changes**

- Peers are `next ^15.5.29 || ^16.4.5` and `react ^19.0.0`. `@comvi/core` and `@comvi/react` are dependencies at the same version as `@comvi/next`.
- `@comvi/next/server`, `/client` and `/routing` are removed: import from the `@comvi/next` root, which serves Server and Client Components. `@comvi/next/config` and `withComvi({ config })` are removed: pass routing to `defineRouting()`. `/middleware`, `/proxy`, `/plugin` and `/navigation` keep their paths, and `MiddlewareConfig` comes from `/middleware`.
- `createNextI18n()` is `createGetI18n({ locales, defaultLocale, timeZone, loader?, … })` (no `now`), which returns the app's `getI18n({ locale?, ns? })`. It resolves `{ t, locale, dir, i18n }` once the namespaces' loads settle.
- `getLocale()` is `(await getI18n()).locale`. `setRequestLocale()` and `setI18n()` are `getI18n({ locale })`; an explicit locale reads no request API. `loadMessages()` is `getI18n({ ns })`. `createNextI18nFromInstance()` is removed. `hasTranslation` is `i18n.has(key, { locale, ns, fallback: false })`.
- `<ComviProvider>` and `<I18nProvider i18n locale messages autoInit>` are the server `<I18nProvider i18n>`; with locale routing, `<I18nProvider i18n routing>` from `@comvi/next/navigation`. It takes no `loading` or `suspense`. The browser instance's `onError`, `plugins`, `loader` and `missing` go into `<I18nClientOptions>` in a `"use client"` component above the provider. `nextPlugin` and `nextPluginLazy` are `<I18nClientOptions plugins>`; `detect()` is not set up there, so detect the locale in the middleware.
- The `@comvi/react` 0.8.0 changes apply to the hooks and `<T>` of the root, and `useFormat()` is on the root. The root exports `createI18n`, `negotiate`, `cdn`, `api`, `createCatalogStore`, `detect`, `persist`, `devtools` and the formatters; the 0.7 re-exports, `icuCompiler`, `loader`, `attachLoader`, `plugins` and `definePlugin` included, are removed. `NextServerInstance` and `ServerTranslationFunction` are replaced by `ServerInstance` and `ServerI18n`.
- With locale routing, wrap `next.config` in `withComvi()` from `@comvi/next/plugin`. It reads `i18n/routing.ts` or `src/i18n/routing.ts` (or `withComvi({ routing: "./path.ts" })`) and writes the routing the browser reads into `.comvi/`. Without it the routed provider fails with `COMVI_ROUTING_PLUGIN`. `withComvi()` refuses Next's own `i18n` option.
- With `pathnames`, the map's cookie rule is opt-in: render `<MapCookieRule />` from `@comvi/next/navigation/extras` once under the routed provider to record a client switch's locale only where the middleware would. Without it every client switch records its locale.
- The locale cookie is `comvi_locale` (was `NEXT_LOCALE`). Keep the old one with `localeCookie: { name: "NEXT_LOCALE" }` in `defineRouting()`.
- Routing defaults. Under `as-needed`, the cookie and `Accept-Language` act on `/` only; `localeDetection.redirectOn: "all"` restores 0.7. A switch to the default locale goes to its prefixed URL (`/en/about`), which records the cookie and redirects. Unknown routing options are errors in development and in the build. `X-Forwarded-Host` is read only with `trustForwardedHost: true`, and the middleware drops a client's `x-comvi-locale` header.
- `useLocalizedRouter().push(href, locale)` is `push(href, { locale, scroll })`, the same for `replace`, and `prefetch(href, { locale, ...options })`; the positional form throws. `createGetPathname()` and `getAlternates()` take the result of `defineRouting()`.
- Hrefs. `href=""` means no URL (an inert link): write `"/"` for the root. A localized URL (`/de/über-uns`) goes as written: write the page's key with `locale`. An object href's `query` is written as Next.js writes it. An href with a scheme other than `http:`, `https:`, `mailto:` or `tel:` (`javascript:`, `data:`), and an origin-less off-site href (`//evil.com`), give the inert link.
- With generated types, a misspelt namespace in `useI18n()` or `getI18n({ ns })` is a type error, and so are the type argument forms `useI18n<"shop">()` and `getI18n<"shop">()`.

**New**

- `useI18n()`, `useLocale()` and `<T>` work in a Server Component after `await getI18n.bindServerHooks({ locale })` in the page or layout.
- `has(key, options?)` from `useI18n(ns)` checks a key against what the render shows. Under a page provider that joins a layout provider it sees the page's catalogs on the server and in the first browser render, where `i18n.has()` does not yet.
- `getAlternates(routing, { locale, href })` returns a page's canonical and hreflang paths. `createRedirect(routing)` returns `redirect()`, which redirects to the URL `<Link>` gives. `hasLocale()` accepts `null` and `undefined`.
- `pathnames` localizes paths with parameters (`"/blog/[slug]": { de: "/artikel/[slug]" }`). A value of `false` takes a page out of i18n or out of one locale. Object hrefs with `params` fill a key's template, and the `Register` interface types them.
- `<LocaleParams>` from `@comvi/next/navigation/extras` and `useSwitchLocalePath()` give a locale switcher the page's translated slugs. The switcher keeps the current query and hash. It follows a change of the query alone where the browser has the Navigation API; elsewhere that change shows at its next render.
- Routing options: `localePrefix: "prefix-and-default"`, `localePrefixes` for custom prefixes, `domains` with `use: [domains()]` (a domain may set its own `localePrefix`), `trailingSlash`, and `redirectStatusCode` in `createMiddleware()`. `alternateLinks({ origin })` from `@comvi/next/middleware` adds the `Link` header of alternates; without `domains`, `origin` is required.
- `withComvi({ types })` writes the typed-translations declaration while `next.config` loads.

**Fixes**

- The middleware marks a page whose locale depends on the visitor `Cache-Control: private, no-store`, so a shared cache does not give one visitor's language to the next.
- Back and Forward to an unprefixed URL of the default locale record the default locale in the cookie.
- Link and redirect helpers resolve dot segments first: `/..//evil.com` stays inside the locale's prefix.
- A template parameter that is `.`, `..` or empty (or a list holding one) is left out in a production build, as a missing value, so `params: { slug: ["..", "admin"] }` cannot leave the page's path. `getAlternates` reads the same rule, and returns `{}` where `getPathname` returns `""`. Development throws `param_value` for it, as before.
- `<T components={{ br: "br" }}>` on a message whose `br` tag holds text (`<br>x</br>`) renders `<br>`, then the text after it, on the server and in the browser, instead of failing the render.
