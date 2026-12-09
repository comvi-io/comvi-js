---
"@comvi/nuxt": minor
---

**BREAKING:** `@comvi/nuxt` 0.8.0 is rebuilt on the 0.8 core and `@comvi/vue`. The data go to `comvi` in `nuxt.config`, the functions go to `comvi.i18n.ts`, and the module creates the instance. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvinuxt) for every removed name.

**Breaking changes**

- The peer range is `nuxt ^3.12.3 || ^4.0.0` (0.7: `^3.0.0 || ^4.0.0`). On Nuxt 4.0.0, override `nitropack` to `2.12.9`.
- `comvi.i18n.ts` default-exports `defineI18nOptions((event) => ({ loader, onError, missing, plugins }))` from `@comvi/nuxt/i18n` in place of an instance factory. `comvi.setup.ts` and `@comvi/nuxt/setup` are removed: move their options into `comvi.i18n.ts`, and setup that needs `nuxtApp` into a Nuxt app plugin.
- `@comvi/nuxt/i18n` exports `defineI18nOptions`, `cdn`, `api`, `createCatalogStore`, `devtools` and the formatters; its other 0.7 exports are gone. `@comvi/nuxt/runtime/*` is no longer exported: composables and components are auto-imports.
- Module options. A non-empty `locales`, `defaultLocale` and `timeZone` are required in the options merged from the app and its layers; a missing one is a build error that names it. `ns` is `namespaces` (omitted, `["default"]`). `defaultNs`, `defaultParams`, `setup`, `apiKey` (and the private runtime config `comvi.apiKey`), `icu` and `basicHtmlTags` are removed. `fallbackLocale` applies only when set. `locales: [{ code, iso }]` is `locales: [{ code, language }]`; `hreflang` uses `code`. The app config `comvi.routing` is removed.
- Build errors: an unknown `comvi` key, `runtimeConfig.public.comvi`, a page parameter named `locale`, a list or `pathnames` key set in two layers (`layer_merge`), and with `comvi.domains` a route rule that caches a page. Without domains, `swr` serves one render to every visitor: use it only on a page whose URL names its locale.
- The locale cookie is `comvi_locale` (was `i18n_locale`). Keep the old one with `localeCookie: { name: "i18n_locale" }`.
- Under `always`, `as-needed` and `prefix-and-default`, `setLocale()` in the browser navigates to the page's URL in the new locale, so the page is mounted again and its component state is lost. It switches in place under `never`, during hydration and in the other cases MIGRATION.md lists.
- `<NuxtLinkLocale>` writes the cookie once the switch lands, not on click.
- Redirects are 307 (0.7: 302), or `redirectStatusCode` for redirects whose locale the URL names. A trailing slash alone is not redirected: `/de/` stays `/de/`.
- `useLocaleHead({ baseUrl })` throws: pass `{ origin }` or set `comvi.alternateLinks.origin`. Without an origin and without `domains`, it emits no canonical and no hreflang.
- `useI18n()` is `@comvi/vue`'s. `addMessages` is `i18n.add`, `hasTranslation` (a computed ref) is `has` from `useI18n()`: `const { has } = useI18n(ns)`, then `computed(() => has(key, { locale, fallback: false }))` where a ref was read (it updates when `i18n.add()` supplies the key), and the formatters are `useFormat()`. `locales` and `defaultLocale` are `useLocales()` and your `comvi.defaultLocale`. `useRouteConfig()` is `useLocalePath()(href, locale)`. `useI18nLoader` and `useI18nPlugins` are removed.
- Nitro: `loadMessages`, `getRequestI18n` and `getServerRuntimeConfig` are `await useTranslation(event, { ns?, locale? })`, which gives `{ t, locale, dir, i18n }`. It throws when the namespace fails to load and no catalog of the locale or its parent is in place, and throws a `RangeError` for a `locale` outside `comvi.locales`. `hasTranslation` on its result is `i18n.has(key, { ns, fallback: false })`.
- The 0.7 setup and instance-factory types are replaced by `NuxtI18nFileOptions` and `I18nOptionsFactory`; MIGRATION.md lists the others. `I18n` is a type only.
- With generated types, a misspelt namespace in `useI18n()` or `useTranslation(event, { ns })` is a type error.
- A catalog request that sends the header `x-comvi-catalog` and reaches no server route answers 404. Only a loader's own request from the server counts: a visitor's request that carries the header gets the page.

**New**

- `comvi.types` writes the typed-translations declaration into `.nuxt/types` (Nuxt 3.21.11+ or 4.6.0+) and checks `comvi.namespaces` against the catalogs.
- `comvi.pathnames` localizes page paths with parameters, in every `localePrefix` mode. A value of `false` takes a page out of i18n or out of one locale. `useLocaleParams(value)` gives the switch and hreflang a page's translated parameter values.
- New `comvi` options include `domains`, `localePrefixes`, `localePrefix: "prefix-and-default"`, `trailingSlash`, `alternateLinks` and `formats`.
- The module creates one instance per server-rendered page request and hands the first render to the browser in the Nuxt payload, so hydration asks the loader for nothing.

**Fixes**

- A loader that imports each catalog with `import()` no longer makes every page prefetch every locale's catalog in a production build.
- A page `redirect` to a path with a query or a hash keeps them in each locale's copy of the page.
- Back and Forward to an unprefixed URL of the default locale record the default locale in the cookie.
- `useLocalePath()` and `<NuxtLinkLocale>` give `""` (an inert link) for a URL with a scheme other than `http:`, `https:`, `mailto:` or `tel:` (`javascript:`, `data:`) and for an origin-less URL that leaves the site (`//evil.com`, `\\evil.com`, `/\evil.com`). An absolute `http:` or `https:` URL is kept, another site's included. Before, such a URL was returned as written.
