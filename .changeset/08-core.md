---
"@comvi/core": minor
---

**BREAKING:** `@comvi/core` 0.8.0 rebuilds the runtime: `createI18n()` is synchronous and takes the loader and plugins as options, ICU plurals and `<tag>` markup are part of every message, and every problem reaches `onError` with a code. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvicore) for the full list of removed and renamed names.

**Breaking changes**

- No `init()` and no `.use()`. Pass `loader`, `plugins` and `namespaces` to `createI18n()`, and `await i18n.ready` before the first render when a loader is configured. A plugin is `{ name, setup(i18n) }`; `setup` is synchronous and returns its teardown function or nothing.
- Subpaths. Removed: `/icu`, `/loader`, `/rich-text`, `/tags`, `/editor-bridge` and the `<script>` global build; the package is ESM only. New: `/cdn`, `/format` and `/ssr`. `/plugins` and `/devtools` have new contents.
- ICU is always on: remove `compiler: icuCompiler`. `{x, number}`, `{x, date}` and `{x, time}` are a `syntax` error: format the value with `@comvi/core/format` and pass the string. `&lt;`, `&gt;`, `&amp;` and `\<` stay as written; write `'<b>'` for a literal tag. A closing tag that closes nothing is a `syntax` error. A tag that is never closed (`a<br>b`) renders as text, as in 0.7.
- A plain `{name}` is always text and prints `String(value)`: a list prints `1,2` (0.7: `12`), and an element or a function is not rendered as markup. `null` renders `{name}` and reports `missing_param`. A tag handler of the core's `t()` receives the list of parts (`RichParts`).
- A catalog value that is not a string is left out and reported as `syntax`: convert numbers and booleans first. Nested catalogs are accepted everywhere, and `flattenCatalog` is removed.
- Options. `ns` is `namespaces`. `defaultNs` is removed: the default namespace is always `default`. `messages` holds the `default` namespace by locale, and `catalogs` holds every namespace by name, then locale. `onMissingKey` and `t(key, { fallback })` are the `missing(key, locale, ns)` option. `onError(error, context)` is `onError(error)` with `error.code`: `missing_key`, `missing_param`, `syntax`, `load_failed` or `invalid_locale`. `compiler`, `missingParam`, `postProcess`, `strict`, `apiKey`, `collectContext`, `exposeGlobal`, `instanceId`, `tagInterpolation` and `devMode` are removed.
- An invalid `locale` option throws a `RangeError`. Match a locale from a URL, cookie or header against your supported locales first, for example with `negotiate()`.
- `defaultParams` and `setDefaultParams()` are gone. Pass the params to each `t(key, params)` call.
- `"ns:key"` keys are gone: use `t(key, { ns })` or `i18n.ns("shop")`. A param or tag may not be named `ns`, `locale`, `markers`, `default`, `i18nKey`, `i18n-key`, `components`, `key`, `ref`, `ref_for`, `ref_key` or an `onVnode…` hook.
- Instance members. `locale` is read-only: switch with `setLocale()`. `on(event, fn)` is `on(listener)`, which returns the unsubscribe function. `addMessages()` is `add(locale, messages, ns?)`. `hasTranslation()` is `has(key, { ns, locale, fallback })`; pass `fallback: false` for 0.7's default. `tRaw()` is `t()`. `destroy()` returns nothing. MIGRATION.md names the replacement of each removed method.
- `setLocale()` and `load(ns)` resolve with `Error | undefined` and never reject for a failed load: `const failure = await i18n.setLocale(code); if (failure) …`.
- Formatters moved to `@comvi/core/format` and take the instance first: `formatNumber(i18n, value)`. `formatRelativeTime(i18n, date, { now })` takes a date and picks the unit. An explicit `locale` that is not a tag throws a `RangeError`. `getTextDirection(locale)` is `i18n.dir`.
- Types. `I18n` is a type only. `TranslationKeys` is the `Catalogs` interface, and the key and param helpers are `KeysOf`, `ParamsFor` and `NsArg`: regenerate the declaration with the 0.8 tooling. `TranslateFn<NS, Out?>` types a rich key as `string | RichParts`. A tag handler annotated `(children: string) => …` is a type error. With generated types, a misspelt namespace in `i18n.ns()`, `load()`, `add()`, `has()` or the `namespaces` option is a type error; the `namespaces` check needs TypeScript 5.0 or later.
- `@comvi/plugin-fetch-loader` gets no 0.8 version: use `loader: cdn(base)` from `@comvi/core/cdn`. `cdnLayout.rootNamespace` is `root`, `cache` is `next`, and a `fallback` entry returns the catalog itself: `de: () => import("./de.json").then((m) => m.default)`. `retry`, `loadOnInit`, `onLoadError` and `onLoadSuccess` are gone: `i18n.load(ns)` retries, and `onError` reports `load_failed`. `api(base, { key })` takes its base URL as an argument.
- `@comvi/plugin-locale-detector` gets no 0.8 version: use `detect({ locales })` and `persist()` from `@comvi/core/plugins`. The defaults changed (query `lang`, one key `comvi_locale` for the cookie and `localStorage`, the query read first), so a returning visitor's stored choice is not found unless you name the old key; see [Keep a stored locale choice](https://comvi.io/docs/i18n/guides/upgrade-to-v08#keep-a-stored-locale-choice). `supportedLocales` is `locales`, `lookupQuerystring` is `queryParam`, and `resolveLocale` is `negotiate()`.

**New**

- `i18n.ns(name)` returns `t` bound to a namespace, and `i18n.load(ns)` loads a namespace or retries a failed one. `i18n.dir`, `i18n.ready` and `i18n.rev()` are new.
- `@comvi/core/cdn`: `cdn(base, { fallback })` serves bundled catalogs when the CDN does not answer, `createCatalogStore()` shares fetched catalogs across a server's instances, and `api(base, { key })` reads the platform API on a server.
- `@comvi/core/ssr`: `handover(i18n)` is what a server render hands the browser (the locale, the time zone, the clock and the catalogs) in the shape `createI18n()` takes.
- `@comvi/core/format` adds `formatDateRange`, `formatList` and `displayName`. New options: `timeZone`, `now`, `formats` and `missing`. `fallbackLocale` also takes a map of lists per locale.
- A namespace that fails to load does not block `setLocale()`. The old locale stays only when every namespace the switch waited for failed and has no catalog of the new locale or its parent.
