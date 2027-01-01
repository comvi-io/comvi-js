This is the reference of `@comvi/nuxt` that the docs site presents at [comvi.io/docs/i18n/nuxt](https://comvi.io/docs/i18n/nuxt); the package README is [README.md](./README.md).

# @comvi/nuxt reference

## What it does

- **Server rendering without a second load.** Each server-rendered page gets its own i18n
  instance, and the browser starts from the catalogs the server rendered with. In a Nitro route,
  `useTranslation(event)` gives the route its `t`.
- **Locale routes from your pages.** The module clones your existing pages into locale routes,
  with [prefix modes](#routing), detection from the locale cookie and `Accept-Language`,
  [localized pathnames](#localized-pathnames), and
  [domains, custom prefixes and the `Link` header](#domains-custom-prefixes-prefix-and-default-and-the-link-header).
  `useLocaleHead()` adds canonical and hreflang links when it has your site's origin
  (`useLocaleHead({ origin })` or `comvi.alternateLinks.origin`) or `domains`.
- **Typed keys and params.** With [`comvi.types`](#typed-keys) (Nuxt 3.21.11+ or 4.6.0+),
  `nuxt typecheck` reports an unknown key or a missing param.
- **Plurals that follow the language.** ICU `plural`, `selectordinal` and `select` in every
  message.
- **Catalogs from anywhere.** A loader in `comvi.i18n.ts`, or `cdn(url)` for JSON on a server or
  CDN ([Load catalogs](#load-catalogs)).

## Install

Nuxt 4.0.0 needs a `nitropack` override before you install, and edge presets are not verified:
see [Compatibility](#compatibility).

```bash
npm install @comvi/nuxt # peer: nuxt ^3.12.3 || ^4.0.0; Vue 3.5 or newer; Node 22 or newer
```

## Setup

Add the module, list your locales in `nuxt.config.ts`, and point `catalogs.dir` at your JSON
catalogs. `useI18n()`, `useFormat()` and `<T>` are auto-imported, and templates have `$t`.

The data go to `nuxt.config.ts` (`timeZone` is required: the server and the browser format dates in
one zone):

```ts title="nuxt.config.ts" check=group=nuxt-app
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "uk"],
    defaultLocale: "en",
    timeZone: "UTC",
    catalogs: { dir: "./locales" },
  },
});
```

Catalogs are nested or flat JSON: `locales/<locale>.json` for the `default` namespace and
`locales/<ns>/<locale>.json` for any other, the layout `comvi pull` writes. A relative
`catalogs.dir` is resolved against the app's root directory, also when a layer sets it. A file's
locale is matched to `locales` case- and separator-insensitively, so `pt-br.json` is the catalog of
`pt-BR`. At build time the module lists the directory and gives each file a dynamic import of its
own, in the browser, the server render and Nitro routes alike: a catalog is its own chunk, fetched
the first time a page needs its locale and namespace, and in a Vite build no page hints it with
`<link rel="prefetch">`. A pair with no file fails to load (`load_failed`): a page renders the
`fallbackLocale`'s text, and `useTranslation(event)` in a Nitro route throws when the locale and
its parents fail to load, even when the `fallbackLocale`'s catalog loads. Another layout is read with `catalogs.fileTemplate`, for example
`"{languageTag}/{namespace}.json"`, the same template as `types.fileTemplate` and the CLI's
`fileTemplate`.

The build stops when the directory does not exist or cannot be read; when two files are one
catalog (`en.json` and `default/en.json`, or `pt-br.json` and `pt_BR.json`); when a locale or
namespace name contains `:`, or a path contains `#` or `?`; and when `comvi.namespaces` names a
namespace that no file has (inline `comvi.messages` count as `default`). Under `nuxt prepare`, a
directory that does not exist yet is a warning, and the map is empty. In `nuxt dev` a catalog you
add or delete is picked up without a restart. An edit is put on the open page in place, without a
reload; the page reloads when it has no i18n instance, or messages that are not in these files, such as inline
`comvi.messages` or ones a loader of your own returns.

```json title="locales/en.json"
{ "home": { "title": "Hello, {name}!" } }
```

`locales/uk.json` holds the same keys in Ukrainian: a key it lacks renders as the key itself, and
with `fallbackLocale: "en"` in `comvi` it renders the `en` message. File paths here are Nuxt 4's (`app/pages/…`);
on Nuxt 3 the same files are `pages/…` and `components/…`.

```vue title="app/pages/index.vue" check=group=nuxt-app
<script setup lang="ts">
const { t, locale } = useI18n();
const switchLocalePath = useSwitchLocalePath();
</script>

<template>
  <h1>{{ t("home.title", { name: "Alice" }) }}</h1>
  <NuxtLink :to="switchLocalePath(locale === 'en' ? 'uk' : 'en')">Switch</NuxtLink>
</template>
```

`locales/default/en.json` is read as the `default` namespace too, but `comvi pull` writes
`locales/en.json` and stops when both exist: keep the root file. A plural is an ICU message, here a
key added to that file:

```json title="locales/en.json"
{
  "home": { "title": "Hello, {name}!" },
  "cart": "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}"
}
```

`t("cart", { count: 0 })` is `Your cart is empty`, `t("cart", { count: 1 })` is `1 item` and
`t("cart", { count: 5 })` is `5 items`. A language switcher lists `useLocales()`:

```vue title="app/components/LocaleSwitcher.vue" check=group=nuxt-app
<script setup lang="ts">
const locales = useLocales();
const switchLocalePath = useSwitchLocalePath();
</script>

<template>
  <NuxtLink v-for="l in locales" :key="l.code" :to="switchLocalePath(l.code)">
    {{ l.name ?? l.code }}
  </NuxtLink>
</template>
```

`<T i18n-key="terms" :components="{ b: 'strong' }">` renders a message with markup: a tag renders
through its `components` entry, else through a slot of its name (`<template #link="{ children }">`),
else as its inner text, and a param is always text
([limit](https://comvi.io/docs/i18n/limitations#params-are-text)). Switching the language is a
navigation: when it ends the URL, the text, the cookie and `<html lang dir>` are all the new
locale's, and the old text stays until the new catalogs are in. In a Nitro route, `const { t } = await useTranslation(event)`
translates with the same options; a namespace that fails to load there throws (the route answers
500 with the loader's error), in production too.

## Typed keys

`comvi.types` needs Nuxt 3.21.11+ or 4.6.0+: on an older Nuxt the module stops with an error that
names your version ([limit](https://comvi.io/docs/i18n/limitations#nuxt-types-version)). It is not
tested on Windows. It types the keys and params from JSON catalogs, the ones the loader imports: add
`types: { from: "./locales" }` (relative to the project root) to `comvi` in `nuxt.config.ts`.
`nuxt prepare`, `nuxt typecheck` and `nuxt build` write `.nuxt/types/comvi.d.ts` from the
`defaultLocale` catalogs, and `nuxt dev` rewrites it when a catalog changes; there is nothing to
commit. A broken catalog fails all three commands. A source that does not exist yet is a warning
under `nuxt prepare` (a `postinstall` before `comvi pull`) and `nuxt typecheck`, which loads Nuxt
the same way, and fails `nuxt build`. For `{ "greeting": "Hello, {name}!" }` in `locales/en.json` the file reads, after a header
comment:

<!-- prettier-ignore -->
```ts title=".nuxt/types/comvi.d.ts (generated)" check=group=nuxt-types
import '@comvi/nuxt';

declare module '@comvi/nuxt' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

From then on, a key that is not in the catalog is a type error that `nuxt typecheck` reports:

```vue title="app/pages/greeting.vue" check=group=nuxt-types check=expect-error
<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <!-- "greting" is not a key -->
  <h1>{{ t("greting", { name: "Alice" }) }}</h1>
</template>
```

A param the message uses is required too. A misspelt namespace literal is an error in
`useI18n(ns)`, `t(key, { ns })`, `i18n.load()`, `add()`, `has()` and `useTranslation(event, { ns })`,
and the error lists the declared namespaces; a name held in a `string` passes `load()`, `add()` and
`has()` unchecked ([limit](https://comvi.io/docs/i18n/limitations#namespace-typos-config)). In
`comvi.namespaces` a misspelt name stops the module: with `types`, every name there must exist in
the `types.from` source (inline `comvi.messages` count as `default`), the same thing the type
checker says for `useI18n("name")`; with `catalogs`, in `catalogs.dir` ([Setup](#setup)). The error lists every unknown name, the source it read and what
that source has; fix the name, or add the catalogs (update a schema with `comvi pull`). The check
runs once, at module setup (`nuxt dev`, `nuxt build`, `nuxt prepare`, `nuxt typecheck`); the dev
watcher does not repeat it after a catalog edit. Without `types` or `catalogs` there is no check. Catalogs with no
`default` namespace take `useI18n("<namespace>")` and `useTranslation(event, { ns })`: the bare
calls are type errors there. The check is on a direct call: the function passed itself as a callback typed `() => …` is not checked. Options typed `any` as a whole show no namespace: write `useTranslation<"shop">(event, options)`. A wrapper hook types its namespace with `NsArg`:
`<N extends NsArg<string>>(ns: N) => useI18n(ns)`. A wrapper's `t` is typed `UseI18n<"shop">["t"]`, the `t` that `useI18n("shop")` returns. Both types are imported: `import type { NsArg, UseI18n } from "@comvi/nuxt"`.

## Namespaces: `isReady`, `isLoading`, `isFetching`, `isFallback` and `ready`

`comvi.namespaces` in `nuxt.config.ts` is the complete set of namespaces loaded at start and held
for the app's life. Without it the set is `["default"]`; a list replaces that set rather than
adding to it, so `namespaces: ["account"]` does not load `default`: write
`namespaces: ["default", "account"]` for both. An app whose catalogs have no `default` lists what
it has, or `[]` to load nothing at start.

`useI18n("account")` binds `t` to the `account` namespace and holds the namespace while the
component is mounted: it loads on the server render, for the locale on screen and for every locale a
switch goes to. `isReady` is `true` when a catalog of the namespace is usable for the locale on
screen. `isLoading` is `true` when none is usable yet and one is loading: render the placeholder. It
is `false` during a switch beside usable text, which stays on screen. `isReady` and `isLoading` both
`false` means the text is unavailable and nothing is loading (a failed load, or no loader): render
fallback content, a retry button for example. `isReady` and `isLoading` are never both `true`, so
either can be tested first, but `!isReady` alone is also `true` while a catalog loads. `isFetching`
is `true` while a load of the namespace is in flight or about to start, beside usable text too: it
is for a busy indicator next to text that stays on screen, or for waiting before a render.
`isFallback` is `true` when the text renders from a fallback locale's catalog alone: no catalog of
the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in place. With
`isFetching` `false`, that catalog failed to load or does not exist, and, when a loader is
configured, `i18n.load(ns)` retries.
`i18n.ready` is something else: a promise that resolves when the loads in flight have settled, the
failed ones too.

## Load catalogs

`catalogs.dir` imports the catalogs bundled with the app. A `loader` that `comvi.i18n.ts` returns
replaces that loader. The factory's second argument holds the same catalogs, keyed as `cdn()`'s
`fallback` reads them: `"<locale>:<ns>"` for every catalog, `"en:default"` included, so any `root`
of `cdn()` finds them. `cdn()` reads its `fallback` only for a locale and namespace whose names it
accepts (ASCII letters and digits, `_`, `-`, `@` and `.`): it refuses a namespace with a space, for example. A catalog is under the locale as `locales` spells it and under its canonical
tag, the form the instance asks for a parent in (`zh-Hant` for `zh-Hant-TW`). Without `catalogs.dir`, it is `{}`.

For JSON files on a server or a CDN,
`cdn(url)` from `@comvi/nuxt/i18n` fetches `<url>/<locale>.json` and `<url>/<ns>/<locale>.json`
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)). The Comvi
platform serves its catalogs in this layout ([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

On the server every request has its own instance, and without a `store` each `cdn()` loader
fetches its catalogs again: make one store above the factory (`const store = createCatalogStore()`)
and pass it, `cdn(url, { store, fallback })`. A stored catalog is answered for 60 s without a
request, then revalidated behind the answer.

### `messages` beside `loader`

An inline catalog (`comvi.messages` in `nuxt.config.ts`, or `add()`) switches off loading for its
own pair of locale and namespace, and for nothing else: the loader is never asked for that pair,
while other namespaces of that locale and the same namespace in other locales still load. So do not
inline a catalog the loader should load. For a bundled catalog that is used when the CDN does not
answer, pass `cdn()` a `fallback`: it is a bundled copy, not a base that the CDN's catalog is laid over
([limit](https://comvi.io/docs/i18n/limitations#messages-and-loader)).

### Report errors with `onError`

`onError` receives every problem as an object with a `code` (`load_failed`, `missing_key` and
others) and the `locale`, `ns` and `key` it concerns. Without it, a development build prints
problems to the console and a production build prints nothing. `onError` reports and changes nothing
else: when a catalog fails, the page still renders, with the `fallbackLocale`'s text or, with no
catalog at all, the key or your "not available" branch.

```ts title="comvi.i18n.ts" check=group=nuxt-cdn
import { cdn, createCatalogStore, defineI18nOptions } from "@comvi/nuxt/i18n";

const store = createCatalogStore();

// `catalogs`: the files of `comvi.catalogs.dir`, used when the CDN does not answer
export default defineI18nOptions((event, { catalogs }) => ({
  loader: cdn("https://cdn.example.com/i18n", { store, fallback: catalogs }),
  onError(error) {
    if (error.code === "load_failed")
      console.error(`No catalog for ${error.locale}/${error.ns}`, error.cause);
  },
}));
```

### A loader that asks your own server: `x-comvi-catalog`

Nuxt renders any URL that no server route answers as a page. If a loader's URL reaches a page and
that page's render loads the same catalog, the server render can recurse without end. Serve
catalogs from a dedicated server route (a file under `server/`) or from files the loader imports,
and never point a loader at a URL that a page can answer.

A loader that requests catalogs from the app's own server sends the header `x-comvi-catalog: 1`
and, on the server, uses the request's `event.$fetch`, as below. On the server, the module answers
a page render with a 404 when the request carries the header and is either an in-process request
whose caller already has a server instance (`event.$fetch` passes the caller's context) or Nuxt's
error render. The load fails with `load_failed`. A request from the browser that carries the
header has no such caller and gets the page. The module does not see:

- A loader without the header, or a bare `$fetch` on the server with or without it. The nested
  render can request the URL again.
- An absolute URL of the app itself. Nitro sends it with the runtime's `fetch`, outside the
  process. (The runtime's native `fetch` with a path such as `/api/i18n/en/default` fails before
  it sends anything.)
- A catalog URL under a route-cache rule (`swr` or `cache`). The cached handler drops the header
  unless `cache.varies` lists it: the loader can get the cached page, and a first, uncached request
  can wait on itself.

The header is not checked for its origin. When a visitor's request carries it, the module is not
set up in Nuxt's error render for that request, so a translated error page can render empty, and a
page's own `event.$fetch` of another page, which forwards the header, gets a 404. For an outside
URL, such as a CDN, do not send the header and do not use `event.$fetch`: it forwards the
request's incoming headers, this one included, to any URL. Use `$fetch` there
([limit](https://comvi.io/docs/i18n/limitations#nuxt-catalog-header)).

```ts title="comvi.i18n.ts" check=group=nuxt-private
import { defineI18nOptions } from "@comvi/nuxt/i18n";

export default defineI18nOptions((event) => {
  // On a server, the request's own fetch forwards the user's cookies.
  const fetch = event?.$fetch ?? $fetch;
  return {
    loader: (locale, ns, signal) =>
      fetch(`/api/i18n/${locale}/${ns}`, {
        signal,
        retry: 0, // one attempt: `i18n.load(ns)` is the retry
        headers: { "x-comvi-catalog": "1" },
      }),
  };
});
```

## A failed `setLocale()`

Switch with a link (`useSwitchLocalePath()`, `<NuxtLinkLocale locale>`): a switch whose catalogs all
fail keeps the locale on screen and its URL, and `onError` gets `load_failed`. With a prefix in the URL
(`always`, `as-needed`, `prefix-and-default`) `setLocale(code)` in the browser, from `$i18n`,
`useI18n()` or a `v-model` on `locale`, is that same switch: it navigates to the URL of the page
in `code` (the page a navigation in progress goes to while its switch still loads, if that page
has a URL in `code`; if it has none, the page on screen), and the route middleware switches the text and writes the cookie when the
navigation lands. The page is mounted again, as after a link, so its component state is lost. The
call resolves when the navigation has ended: with an `Error` when the switch was
refused (the loader's, or the one that ended the navigation), and with `undefined` otherwise (also when a newer navigation or call overtook it: read
`locale`). A locale another domain serves is a document load of that domain's URL. It changes the
i18n instance only (the text and the cookie, not the URL) during hydration (in an
`ssr: false` app a call at startup changes the cookie only: the first navigation applies the URL's
locale), for a page with no URL in `code` (a page outside i18n or switched off there in
`comvi.pathnames`), inside a route middleware, and while a navigation is still under way after its
middleware ran (its page's code loading, or an app's own router guard running); then the URL keeps
the navigation's locale while the text follows the call (and the cookie too, unless that navigation
is itself a switch, whose locale the cookie then records), so call `setLocale()` after the
navigation ends, or switch with a link. In an app's global route middleware during a client
navigation the call changes the cookie, but the module's middleware runs after it and applies the
URL's locale again, so the text ends in the URL's locale. In a page's own middleware the text and the cookie follow the call and the URL keeps its locale. To
show another locale from a middleware, redirect to its URL instead of calling `setLocale()`.
Under `localePrefix: "never"` `setLocale()` changes the text and the cookie, and a link switches too. On the server `setLocale()` switches the instance only, for what renders after the call: it writes no cookie, and parts of the page already rendered keep the earlier locale, so the HTML can mix locales and fail to hydrate. Do not call it during a server render: the request's locale comes from the URL (or the cookie and `Accept-Language` on an unprefixed entry), and a page that needs another locale redirects to that locale's URL.
`setLocale()`
keeps the locale
and the text on screen, and resolves with an `Error`, only when the new locale's own load failed in
every namespace it waited for and none of them has a catalog of the new locale or its parents (`de`
for `de-AT`) in place, a cached one included. The `Error` is the loader's own when the loader
rejected with an `Error`, else one whose `cause` is the rejection; an `Error` from another realm
or with a `then` property is wrapped too. Calling `setLocale()` again calls the loader again.

`setLocale()` and `i18n.load()` do not reject for a failed load: they resolve with the failure or
with `undefined`. A call that a newer `setLocale()` overtook resolves `undefined` too, and `locale`
is what is on screen. Write `const failure = await setLocale(code)` and test
`failure !== undefined`.

## Retry with `load()`

A namespace whose load failed renders its "not available" branch, and mounting the component again
does not call the loader. `i18n.load(ns)` does: it calls the loader again for the catalogs of `ns`
that failed, and it resolves with an `Error` only when the locale's own catalog fails again
and no catalog of its parents (`de` for `de-AT`) is usable; a `fallbackLocale`'s does not count. On
a client navigation the component shows its loading branch until the namespace is in. To keep the
previous page on screen instead, wait for the load in the page's setup, as the `await` line does:

```vue title="app/pages/account.vue" check=group=nuxt-app
<script setup lang="ts">
const { t, locale, setLocale, isReady, isLoading, isFetching, i18n } = useI18n("account");
const retry = () => i18n.load("account");
if (isFetching.value) await retry(); // settles, failed or not: isReady and isLoading pick the branch
const failed = ref(false);
async function toggle() {
  failed.value = false;
  const failure = await setLocale(locale.value === "en" ? "uk" : "en");
  if (failure !== undefined) failed.value = true;
}
</script>

<template>
  <p v-if="isLoading">…</p>
  <button v-else-if="!isReady" @click="retry">Not available. Retry</button>
  <h1 v-else>{{ t("title") }}</h1>
  <button @click="toggle">{{ failed ? "Could not switch. Try again" : locale }}</button>
</template>
```

## Routing

`localePrefix` decides the URLs: `as-needed` (the default) gives `/about` and `/de/about`, `always`
`/en/about` and `/de/about`, `never` `/about` for every locale, `prefix-and-default` (below) as
`as-needed` with `/en/about` answered too. Under `as-needed` `/about` is the
default locale's URL, cookie or not, and records nothing (Back or Forward to it from another
locale's page records the default locale); `/`, and any unprefixed URL under `never`
or `always`, reads the `comvi_locale` cookie, then `Accept-Language`, and the module records the
locale in the cookie. `localeDetection: { redirectOn: "all" }` makes `/about` follow the cookie too
(on a client navigation it reads the cookie and the query
only, not request headers). Under `as-needed` and `prefix-and-default`, Back or Forward in the
app to any unprefixed URL, `/` included, shows the default locale and records it, without reading
the cookie or a locale query parameter: such an entry stays in the history only while it shows the
default locale. Under `never` and `always`, Back and Forward detect the locale as any other
navigation does. A query parameter named in `localeDetection.queryParam` is read on
any unprefixed URL when `localeDetection.order` has `query`, and wins where it stands first in
that order (the default). A redirect sets a locale query parameter the URL carries to the locale
it goes to. A switch to another locale
(`useSwitchLocalePath()`, `<NuxtLinkLocale locale>`) links to that locale's prefixed URL in every
mode, the default locale's included (`/en/about`; `/de/about` under `never`), which records the
choice and, where the public path has no prefix, redirects to it; the locale on screen gets its
public path. The router knows those URLs: for each such prefix the module adds one route record
(`/en/:comvi(.*)*`) that is no page of the app and renders nothing, so a switch link is neither
a "No match found" warning of vue-router nor, when a newer navigation overtakes it, a 404.
`useLocalePath()`,
`useSwitchLocalePath()`, `useLocaleRoute()` and `<NuxtLinkLocale>` build the links, and
`useLocaleHead({ origin })` adds canonical, hreflang and `og:locale` (it calls `useHead()` itself;
call it once, in `app.vue`). `origin` is your site's origin (`"https://example.com"`: scheme, host
and port, no path; `app.baseURL` is added after it); without it,
the `comvi.alternateLinks.origin`; with neither, no canonical and no hreflang (a development
warning says so), because the request's own host could be set by any client. With `domains` each
URL is on its locale's domain. `useLocales()` lists the configured locales (each `{ code, name?,
language?, dir? }` and no other field, read-only) for a language switcher
([Nuxt guide](https://comvi.io/docs/i18n/nuxt)). A locale object's `language` (`{ code: "en",
language: "en-US" }`) sets `<html lang>` and `og:locale`; hreflang, in the head and in the `Link`
header, is the locale's code.

`<NuxtLinkLocale>` passes every `<NuxtLink>` prop on, and `href` is another name of `to`. With
`external` it does not add the locale to a path: use it for a file or another app on the same host
(`<NuxtLinkLocale to="/file.pdf" external>`). A route by its name (`:to="{ name: 'about' }"`) and a
link with its own `locale` are pages of your app, so they get the locale with `external` too. As with
`<NuxtLink>`, no `external` link gets `app.baseURL`: with a base, write it in front of a path that
starts with `/`, or leave `external` out for a page of your app. The `hash` of a route object needs
no `#` here. A URL that is refused without `external` ("Untrusted paths") is refused with it too.

Every `comvi` option is fixed at build time: the route table is built from them, and the module
bakes them into the app. Nothing of the module is in `runtimeConfig`, so a `NUXT_PUBLIC_*`
variable does not change them; set `comvi.*` in `nuxt.config.ts` and build again. Setting
`runtimeConfig.public.comvi` is a build error, and so is an unknown `comvi` key (`unknown_key`).

### Trailing slash and redirect status

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    trailingSlash: true,
    redirectStatusCode: 308,
  },
});
```

`trailingSlash: true` ends every URL the module makes with one `/`: links (`useLocalePath()`,
`useSwitchLocalePath()`, `useLocaleRoute()`, `<NuxtLinkLocale>`), canonical and hreflang, and
every redirect of the route middleware; a locale's root is `/de/`, and a last segment with a dot
(`/v1.2`, `/blog/node.js`) gets none. `false` ends none with it. Unset, a URL keeps the slash as
the link was written. The middleware never redirects for a slash alone: `/de/ueber-uns` and
`/de/ueber-uns/` are the same page (Nuxt's router matches both, and neither Nuxt nor Nitro
redirects on a slash). `router.options.strict: true` matches no URL with a slash to a page
without one, so with `trailingSlash: true` it is a build error (`slash_strict`).

`redirectStatusCode` is the status of a redirect whose locale the URL itself names and that
writes no cookie; every other routing redirect is 307. One rule decides it:

| Redirect                                                                                                                                                    | Locale from                          | Status               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------- |
| `/de/about` → `/de/ueber-uns` (another locale's path, another spelling)                                                                                     | the prefix                           | `redirectStatusCode` |
| `/ueber-uns` → `/about` under `as-needed`                                                                                                                   | the default an unprefixed path names | `redirectStatusCode` |
| `/en/about` → `/about`, any prefix under `never` (a named switch lands there)                                                                               | the prefix, dropped                  | 307                  |
| `/` → `/de`, `/about` → `/de/about` under `always` or `redirectOn: "all"`                                                                                   | the cookie, a header or the query    | 307                  |
| a page switched off in the cookie's locale → another locale                                                                                                 | the sources again                    | 307                  |
| `/nachrichten/sale` → `/news/sale`: a page outside i18n reached by another unprefixed spelling of its own URL (with a prefix, `/de/news/sale`, it is a 404) | as the request's locale was chosen   | by that locale       |

A redirect whose locale the path names and whose target keeps that prefix writes no cookie: the
target page's load does. So a crawler or a first visit sees the configured status. On a direct
entry Nuxt follows the middleware's redirect inside the same request and answers with the
redirect's status; the browser's next request, for the `Location`, writes the cookie. A cached
301 or 308 never skips a switch: the named switch's redirect drops a prefix and stays 307. In the
browser a client navigation has no status: the router follows any redirect alike.

A redirect of your own in Nuxt's `routeRules` comes before the module's, on the server and in a
client navigation. It covers the path it names and no other locale's, so an old URL of two locales
needs two rules:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  routeRules: {
    "/old-pricing": { redirect: "/pricing" },
    "/de/old-pricing": { redirect: "/de/preise" },
  },
});
```

The status is Nitro's: 307 for a string, or your own with `{ to: "/pricing", statusCode: 301 }`.

In a client navigation a language switch comes first. `/en/about`, where English is the default
locale and `/about` is its page, is the link of a switch to English, so the module goes to `/about`
in English whatever a rule such as `/en/**` says. The same holds for a domain's default locale and,
under `never`, for every locale. An old address with no such page (`/en/old-pricing`) follows its
rule, and so does one that is not the page's own in that locale (`/de/pricing` under `never`, where
German has `/preise`). With a catch-all page every address has a page, and an app without pages has none to compare
with, so there add a rule for `/old-pricing` too. Under
`prefix-and-default`, where `/en/about` is a page, your middleware sees `/en/about`, then the rule
is followed. The cookie records the switch when that navigation completes.

Two differences are Nuxt's own: a client navigation to a redirected path drops the query, and on
Nuxt 3 it does not fill in a target that ends with `/**`.

`nuxt generate` writes `about/index.html` for every page. With `trailingSlash: true` every link
(`/about/`) loads that file on any static server. With `false` (or unset) a link is `/about`: a
host that serves `about/index.html` for it answers at once, a plain static server (nginx's
default, `python -m http.server`) first redirects to `/about/` (one more request per link).

## Localized pathnames

`pathnames` gives a page its own path in a locale. The key is the page's route path as a template
(`pages/blog/[slug].vue` is `/blog/[slug]`; a page with `definePageMeta({ path })` is keyed by that
path, and its file's path is no key); a locale without a value keeps the key's path:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    pathnames: {
      "/about": { de: "/ueber-uns" },
      "/blog/[slug]": { de: "/artikel/[slug]" },
    },
  },
});
```

A translation renames literal segments only: `[name]`, `[[name]]` and `[...name]` keep their
place and their name (`/blog/[slug]` → `/artikel/[slug]`, not `/[slug]`). A key's literal segments
use `A–Z`, `a–z`, `0–9` and `.` `_` `~` `-` only; values are readable text in any script
(`/über-uns`), sent encoded. `/de/blog/hello` redirects once (307, or your `redirectStatusCode`) to `/de/artikel/hello`; a URL
that names a page by another locale's literal path (`/de/about` for `/ueber-uns`) redirects to
this locale's. The map's paths are case-sensitive: `/de/artikel/NEU` is the `[slug]` page even
beside a `/blog/new` → `/artikel/neu`. A child of a renamed page keeps its own path: `/about/team`
stays `/de/about/team` unless the map names it too. A request is never redirected for its trailing
slash alone; `trailingSlash` shapes the URLs the module makes.

`useLocalePath()`, `<NuxtLinkLocale>` and `useLocaleRoute()` take the page's own path
(`/blog/hello`), a literal path that one page has in some locale (`/ueber-uns`), or a named route
(`{ name: "blog-slug", params }`), and return the path in the target locale. A path that matches
another locale's PATTERN (`/artikel/hello`) is not read as that page: write the page's own path
or its name. A string path is read without a locale prefix written in it, and the rest as a path:
on `/de/de/help` (the page `/[section]/help` with `section` `de`, under `as-needed`)
`localePath("/de/de/help", "en")` is `/de/help`, which the middleware reads as the German `/help`,
and `<NuxtLinkLocale to="/de/de/help" locale="en">` links to `/en/de/help`, which it redirects
there too. To switch the page on screen, use `useSwitchLocalePath()`, which reads the route
itself: `useSwitchLocalePath()("en")` is `""` here, the page has no `en` URL whose first segment
is not read as a prefix. A named route of a page of the map is a template: `{ name: "blog-slug", params: {
slug: "a/b" } }` gives `/de/artikel/a%2Fb`. Its params are decoded strings or numbers (a list for
`[...name]`), encoded once per segment; a missing required param, an empty, `.` or `..` value, a
list for a single param or another kind of value throws (`param_missing`, `param_value`,
`param_kind`). `useSwitchLocalePath()` and `useLocaleHead()` read the page on screen by its route,
so its params carry over; canonical and hreflang name each locale's own path, and a locale where
that path is another page's gets no alternate. Under `localePrefix: "never"` one URL serves every
locale: `useLocaleHead()` writes the canonical and no hreflang.

The module checks your pages and options at build time (the map's checks only with a map), and
stops the build when:

- a key names no page (`missing_page`);
- a page has a parameter named `locale` (`[locale].vue`, a `[locale]/` directory), with or
  without a map (`locale_page`): the module adds each locale's prefix itself;
- a page's path begins with a locale's prefix, its custom prefix or else its code (`prefix_page`,
  with or without a map, in every prefix mode): move the page, or give the locale another prefix
  in `localePrefixes`. Under `never` there are no prefixes, so the check is by code and the only
  fix is to move the page. A `routeRules` redirect from such a path is not a page and is allowed;
- a locale's prefix is one the middleware leaves alone, `api`, `_nuxt` or one starting with
  `__nuxt` (`prefix_reserved`), with or without a map;
- a route name ends in `___<locale>` or `___default` (the names the module gives its routes,
  `name_suffix`): rename it with `definePageMeta({ name })`;
- two pages have one route name (`p/[id].vue` and `p/[[id]].vue`, `duplicate_name`): name one of
  them;
- an `alias` of any page matches the map's paths (`alias_overlap`), or starts with a locale code
  (`alias_locale`);
- a page outside the map overlaps it and, listed, breaks one of the map's rules (`listed_page`);
- a page the module cannot read as a template (`post-[id].vue`, a `path` with a custom pattern)
  could match the map's URLs (`unsupported_page`): give it whole-segment parameters;
- a root optional page (`[[x]].vue`) sits beside the map (`root_optional`): write `[x].vue`;
- Nuxt does not scan page meta (`experimental.scanPageMeta: false`) and a page sets
  `name`, `path`, `alias` or `redirect` in `definePageMeta`, or spreads an object there
  (`page_meta`). The check reads the keys of an object literal written in the call,
  `definePageMeta({ … })`; in a `.vue` page it reads the `<script>` blocks only. It does not see
  a variable or an imported constant passed as the argument, a computed key, a call with a type
  argument, the macro under another name, a `<script src>` file, or a later call that does not
  start its line;
- `experimental.early404` is on (`early404`): Nitro would answer `/de/about` with a 404 before the
  redirect;
- a nested section is partly `false` (a parent `false` and a child not, or the reverse), or a
  page with child pages is `false` in one locale (`false_nested`): nested pages share their
  parent's route, so a section leaves i18n whole or not at all;
- an array option (`comvi.locales`, `localeDetection.order`, …) or one key of `comvi.pathnames`
  is set in two layers (`layer_merge`, below);
- `trailingSlash: true` meets `router.options.strict: true` (`slash_strict`);
- `comvi.locales` is missing or empty (`no_locales`), or `comvi.defaultLocale` is missing
  (`no_default_locale`), after Nuxt has merged the layers.

A value outside an option's set (`trailingSlash: "yes"`, `redirectStatusCode: 300`) stops the
build with `invalid_value` and the allowed values.

The list names the errors a Nuxt app is most likely to meet, not all of them. The map's keys and
values have more rules, each with a code of its own: the path grammar (`segment`, `not_absolute`),
a value that keeps the shape of its key (`shape`), two pages that would match one URL (`overlap`,
`duplicate`). Every routing error message names the entry (`pathnames["/about"]["de"]`) and the
rule it breaks.

A page outside the map whose path overlaps the map (a root `[...slug].vue` beside `/blog/[slug]`)
is listed by the module, as if written with `{}`, follows the same rules and is case-sensitive like
the map's pages; a root catch-all is then every locale's own path for any URL no other page has.
`[...name]` also matches the empty path, as Nuxt's own catch-all does, except at the root. A URL
that differs only in case from a page that overlaps nothing of the map still reaches that page.

### Pages outside i18n and locales switched off

`false` takes a page out of i18n, `{ de: false }` switches it off in one locale:

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    timeZone: "UTC",
    pathnames: {
      "/admin": false,
      "/about": { de: false, fr: "/a-propos" },
    },
  },
});
```

A page `false`:

- has one URL, its own path (`/admin`), in every mode: the module does not copy it into the
  locales and keeps it under `always`; the URL is case-sensitive;
- is served without i18n at that URL: no locale chosen, no cookie written, no redirect;
- answers 404 under a locale prefix (`/de/admin`);
- does not cover deeper paths (`/admin/users` is an ordinary page; a section is below);
  `/Admin` or a path that does not decode (`/admin/%ZZ`) is not that page and goes through i18n;
- starts with a literal segment (`/[x]` cannot be `false`: `false_param`);
- is linked by its own path from every locale (`localePath("/admin", "de")` is `/admin`); a switch
  to another locale on it has no URL; it has no canonical and no hreflang.

A locale `false` for a page:

- gets no route of the page: `/de/about` answers 404;
- is never chosen for that page by detection: `/about` with a `de` cookie under `redirectOn:
"all"` reads the same sources again, skipping `de` (here the default `en`), and writes no
  cookie (nor does the run of its redirect inside the same request or navigation); with no locale
  left the answer is 404 (in the locale first chosen). Accept-Language is read among the locales
  where the page has a URL (`de,uk;q=0.5` with `de` off gives `uk`). A page that has no URL in the
  visitor's language never changes their language cookie: opening `/uk/…` of it, after that
  redirect or from any link, keeps `de`, and the next page is German again. A switch from
  another locale of the same page (`/about` → `/uk/pro-nas` in the browser) writes it, whoever
  made the link. Limit: a switch link opened as a new document load (no JavaScript, a new
  tab) has no page it comes from and keeps the cookie;
- gives `""` from `useLocalePath()`, `useSwitchLocalePath()` and a named route, with no warning,
  and `undefined` from `useLocaleRoute()`: write `v-if="switchLocalePath('de')"`, or let
  `<NuxtLinkLocale :to="switchLocalePath(l)" :locale="l">` render the inert link (a `to` of `""`
  is the inert link, never the locale's home);
- makes `<NuxtLinkLocale locale="de">` an inert link: an `<a role="link" aria-disabled="true">`
  without `href` or handlers, that does nothing;
- leaves the locale out of hreflang (and out of `x-default` when it is the default locale).

`false` in every locale is an error (`all_false`): write `false` for the page. A page `false` has
one URL, read in whichever locale the request has: when another page's path meets it at the same
rank, or outranks it, in some locales only, the build stops (`false_overlap`); a path that meets
it the same way in every locale, or that it outranks everywhere (`/shop/sale` beside
`/shop/[id]`), is fine.

A whole section leaves i18n by listing each of its pages as `false`, whatever the file layout:

```ts title="nuxt.config.ts"
// pages/admin/[...path].vue: one catch-all page file (it also answers /admin)
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    pathnames: { "/admin/[...path]": false },
  },
});
```

```ts title="nuxt.config.ts"
// pages/admin/index.vue and pages/admin/users.vue (a flat directory), or the same pages under a
// nested layout pages/admin.vue: every page of the section, the layout's index included
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    pathnames: { "/admin": false, "/admin/users": false },
  },
});
```

With a nested layout the section is one subtree, unprefixed, not copied into the locales; a page
of it left out of the list (or listed with locale paths) stops the build (`false_nested`). Under
`localePrefix: "never"` a locale cannot be `false` (`unprefixed_false`): one URL serves every
locale.

### Translated parameter values: `definePageMeta({ localeParams })`

A page whose params differ by locale (a slug from a CMS) names them in `localeParams`, a function
of the route in `definePageMeta()`. Comvi calls it before the page renders, so every language
switch (in the page, a layout or `app.vue`), `<NuxtLinkLocale locale>` to the page and hreflang
have the translated URL in the server HTML, streamed and prerendered pages included. Any page
works, in an app with or without `pathnames`: off the map the locale's values replace the route's
params by name and the router builds the URL.

The page and the function read one entry, so give them one composable: `useAsyncData()` with a key
asks once, and `getCachedData` hands the page what the function has loaded (its third argument
needs Nuxt 3.17 or later).

```ts title="app/composables/usePost.ts" check=skip:nuxt-auto-imports
export const usePost = (slug: string) =>
  useAsyncData(`post:${slug}`, () => $fetch(`/api/posts/${slug}`), {
    // The first call of a key asks; the next ones read its answer. `refresh()` asks again.
    getCachedData: (key, nuxtApp, ctx) =>
      !ctx?.cause || ctx.cause === "initial"
        ? (nuxtApp.payload.data[key] ?? nuxtApp.static.data[key])
        : undefined,
  });
```

```vue title="app/pages/posts/[slug].vue" check=skip:nuxt-auto-imports
<script setup lang="ts">
definePageMeta({
  // { en: { slug: "hello" }, de: { slug: "hallo" }, uk: { slug: "pryvit" } }
  localeParams: async (route) => (await usePost(String(route.params.slug))).data.value?.slugs,
});
const { data: post } = await usePost(String(useRoute().params.slug));
</script>

<template>
  <h1>{{ post?.title }}</h1>
</template>
```

The switch itself is the usual `useSwitchLocalePath()`, anywhere in the app. The function:

- runs on the server for a page rendered there, and in the browser on a navigation to the page.
  Hydration, a change of the query or the hash alone, and a prerendered or cached page's payload
  reuse its values;
- can return the values or a promise of them; with `null` or `undefined` the values of an active
  `useLocaleParams()` apply, and without one the slug on screen stays;
- runs before the page's own route middleware, so an entry behind a login needs its check in the
  API; the navigation waits for it, so its time adds to the time to the first byte;
- can use Nuxt's composables, like a route middleware. It is moved out of the page's
  `<script setup>`, so it cannot use the variables of the setup;
- if it throws, the error is logged and the page renders without the values. In development a value
  the page cannot use fails the navigation with the `param_*` errors below.

The values are the ones of the navigation: after `refresh()` with changed slugs the switch follows
at the next navigation to the page. With the `getCachedData` above, a page opened again in the same
tab shows its first answer until `refresh()`.

Where `localeParams` gives values, they replace those of `useLocaleParams()` on that page as a whole,
with no merge per locale. A nested page's `localeParams` replaces its parent's.

#### `useLocaleParams()`: values a component knows

For values only a component has, call `useLocaleParams()` in its setup:

```vue title="app/pages/blog/[slug].vue"
<script setup lang="ts">
// The post's slug in every locale, as your CMS returns it (a value, a ref or a getter).
const slugs = { en: "hello", de: "hallo", uk: "pryvit" };
useLocaleParams({ en: { slug: slugs.en }, de: { slug: slugs.de }, uk: { slug: slugs.uk } });
</script>
```

List every locale, the default included: a locale the values do not give keeps the value on
screen, so on the German page an English link without `en` would carry the German slug. The values
are decoded; `undefined`, like a param a locale does not give, keeps the value on screen. In development a value the page cannot use (a name its path does not have, `""`, `.`,
`..`, a list for a single param) throws where you give it (`param_unknown`, `param_missing`,
`param_value`, `param_kind`); in production that locale simply has no URL (the switch gives `""`,
hreflang leaves it out).

They belong to the component that calls `useLocaleParams()`, while it is active: set in its setup
(and again when `<KeepAlive>` brings it back), gone when it is unmounted or deactivated. An
aborted navigation changes nothing. A ref or a getter is read when a link is made, for the page
on screen then. A plain value from the page applies to the URL it was set on; from a parent page
or a layout it applies to whatever page is on screen while that component is active, and a name
that page does not have is ignored (give a layout a getter). On the server they live with the
request.
Limit: a switch rendered before the page's `<script setup>` runs (one in `app.vue` or a
layout) has the slug on screen in the server HTML, and the translated slug once the page has
hydrated; `definePageMeta({ localeParams })` has it in both. A switch inside the page, and
hreflang, have it in the server HTML either way.

### `localePrefix: "never"`

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "never",
    timeZone: "UTC",
    pathnames: {
      "/about": { de: "/ueber-uns" },
      "/blog/[slug]": { de: "/artikel/[slug]" },
    },
  },
});
```

With `never`, every locale's paths share one unprefixed URL table: the default locale's paths,
then each locale's that differ (`/about` and `/ueber-uns` both exist). On a first visit, a path
that one locale alone has names that locale, before `Accept-Language` and also with detection
off; a cookie wins over it (`/ueber-uns` with an `en` cookie redirects to `/about`). A switch
carries the locale's prefix once (`/de/about`), which records the choice and redirects to the
public path (`/ueber-uns`). Two pages may share a path across locales only as the same page: the
build checks it. There is no hreflang. A root `[slug].vue` or `[...slug].vue` beside any page
the map renames is a build error under `never` (`listed_page` or `unprefixed_overlap`): it would
answer the other locale's paths too. An app whose root is a catch-all (a CMS, city landing pages)
keeps it under a prefix mode.

Limit: a path two locales share (`/artikel/[slug]` for `de` and `fr`) is one route, named
after the first of them (`blog-slug___de___default`), so `useLocaleRoute()(…, "fr")` answers that
route; its URL is right in every locale.

Limit: a prefix is removed once per middleware run; `/de/en/about` takes two redirects on a
client navigation, one per leading locale code (on a direct entry Nuxt's server follows them
inside the request: one 307).

Limits:

- A route another module adds after the module has built its table (a later `pages:extend`; with
  `scanPageMeta: "after-resolve"`, the Nuxt 4 default, a later `pages:resolved`), or a `routes`
  function in `router.options`, has no route per locale: on a URL of the map it answers 404.
- With page-meta scanning on, a `definePageMeta` route field (`name`, `path`, `alias`, `redirect`)
  whose value is not a literal is not on the page's record at build time: the module does not see
  it, and Nuxt applies it at runtime over every locale's route. Write a literal. Without scanning,
  the key alone stops the build (`page_meta`), whatever its value.
- `nuxt generate` (checked on Nuxt 3.21 and 4.6): pages outside i18n and every locale's pages
  are written; a URL that answers 404 (a prefix on a page outside i18n, a locale switched off) is
  no file, and Nuxt reports it as a prerender error if you list it; a redirect is a meta refresh
  to the default locale's URL (there is no cookie or header at build time), so under `never` a
  path two locales share goes to the default locale's page.
- `useTranslation(event)` in a server route does not read the locale of a path under `never`
  (a server route is not a page).
- `router.options.strict` set in an `app/router.options.ts` file is not read at build time (only
  `router.options` in `nuxt.config` is): with `trailingSlash: true` every URL would then 404.
- Under `nuxt generate` a redirect is a meta refresh, so `redirectStatusCode` applies to a
  server only.
- Two kinds of URL are redirected without a route record of their own, because no link of the
  module goes there: an unprefixed URL under `always` (`/about` → `/en/about`), and with
  `pathnames` a page's path of another locale (`/de/about` → `/de/ueber-uns`, `/ueber-uns` →
  `/about`).
  The redirect is the same; vue-router's development build logs "No match found" for such a
  URL (on a server too, when `NODE_ENV` is not `production`, which a production deployment normally sets), and on Nuxt 3 a navigation to
  one that a newer navigation overtakes before the redirect shows Nuxt's 404 page until the
  next navigation ends. Build links with `useLocalePath()` or `<NuxtLinkLocale>`.

## Static sites and `ssr: false`

`nuxt generate` writes files, and no server answers a request. The module adds what the server
would do:

- **The first visit to `/`** opens in the visitor's language. The root page has one small inline
  script. It follows `localeDetection` (`order`, `queryParam`, your own `resolveAcceptLanguage`),
  keeps the query and the hash, and writes the locale cookie. Only `/` does this: any other page
  stays in the language of its URL. Search engine crawlers stay on `/`. So does a visitor whose
  stored language has no page of its own at its root (your app redirects it, for example).
- **An old address of a translated page** (`/de/pricing` where German has `/preise`) is a page that
  goes on to `/de/preise`. A page with a parameter has one for each address Nuxt generated.
- **`/` under `localePrefix: "always"`** is such a page too. It goes to the default locale.

What your app answers at such an address stays: a file in `public/`, a page or a redirect. If it
refuses the address (a 404), no page is written and the build does not fail. A server error (500)
fails the build, as on any other page.

With `ssr: false` every URL has the same empty page, on a Node server and in a generated site. The
script is in that page and chooses on `/` only, before the app starts. Under `as-needed` it also
records the choice when someone opens a switch link to the default locale (`/en/about`), as the
pages of a generated site do. A page that does not exist in the visitor's stored language keeps
that choice, as on a server. Under `never` it only writes the cookie: on a switch link
(`/de/about`) the language of the link, on any other URL the visitor's language. With `pathnames`
the visitor's language is written on `/` only, because `/preise` already names its language.

`localeDetection: false` turns the script off. The limits:

- The `header` source of `order` is skipped, because a page cannot read request headers. If
  `resolveAcceptLanguage` is your own function, it must not use variables from outside itself.
- A Content Security Policy that blocks inline scripts blocks this one, and `/` stays in the
  default locale, as it does without JavaScript. Nuxt's own inline script needs the same
  permission. You can allow the script by its hash, which the browser prints in the console. The
  hash can change with your `comvi` options, your pages, `app.baseURL`, the languages you generate
  and the version of `@comvi/nuxt`.
- A page that goes on to another one drops the query and the hash. Only the script on `/` keeps
  them.
- Opening a page by its address records its language only for the switch links above. A visitor who
  opens `/en/about` in a new tab under `always` is still sent to `/de` from `/` if `de` is stored.
  A switch inside the app records the language in every mode.
- An unprefixed address under `always` other than `/` has no file (`/about` for `/en/about`).
- Under `never` every language has the same `/`, so in a generated site with server rendering it
  stays in the default locale.
- With `domains` the module adds nothing. The same with `ssr: false` and `hashMode`: set
  `router.options.hashMode` in `nuxt.config`, because the module does not read
  `app/router.options.ts`.
- `ssr: false` for one route in `routeRules` is not covered on a server: there `/` follows the
  query and the cookie, but not the browser's languages.

## Domains, custom prefixes, `prefix-and-default` and the `Link` header

Each of these is a `comvi` key. The module adds the code of `domains` and `alternateLinks` to the
build only when the key is set; an app without them ships none of it.

### `prefix-and-default`

The mode is spelled in kebab-case like `as-needed`; the spelling with underscores (`prefix_and_default`) stops the build with a message naming this one.

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    localePrefix: "prefix-and-default",
  },
});
```

As `as-needed`, and the default locale also answers with its prefix: `/en/about` is 200 and
records the cookie, `/about` is 200 and records nothing. Links, canonical, hreflang and
`x-default` name `/about`, so moving from `as-needed` moves no canonical. A switch to the default
locale links to `/en/about` and lands there without a redirect. No link leads to `/en/about`
otherwise: it is reachable, not linked. A `switch` over `localePrefix` in your own code gets this
fourth value.

### Custom prefixes: `localePrefixes`

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "en-GB", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    localePrefixes: { "en-GB": "/gb" },
  },
});
```

`/gb/about` is `en-GB`. Every URL the module makes writes the prefix; the cookie, `hreflang` and
route names (`about___en-GB`) keep the code. A prefix is one segment after `/` (an inner dot is
fine: `/v1.2`), unique, and not another locale's code. `/en-GB/about` names no locale then: the
request goes as written, and your pages decide its 404. Under `localePrefix: "never"` the key is
accepted and does nothing. Layers merge the map key by key; one key in two layers stops the build.

### Domains

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    timeZone: "UTC",
    domains: [
      { domain: "example.com", defaultLocale: "en", locales: ["en", "de"] },
      { domain: "example.de", defaultLocale: "de", locales: ["de"] },
      { domain: "example.fr", defaultLocale: "fr", locales: ["fr"] },
    ],
  },
});
```

Each domain serves its `locales`, its `defaultLocale` without a prefix. The host is the request's
`Host`, compared with the port and without case; `X-Forwarded-Host` (its first value) only with
`trustForwardedHost: true`, behind a proxy that sets it. An unknown host works as without domains,
with the top `defaultLocale`. Detection on `/` chooses among the host's locales, and a path without
a prefix is the host's default.

A locale's home is the domain where it is the default, else the first that lists it. A link to a
locale this host serves stays relative; any other is absolute on the locale's home: on
`example.com`, `localePath("/about", "fr")` gives `https://example.fr/about`, and a switch to
French (`switchLocalePath("fr")`, `<NuxtLinkLocale locale="fr">`) names its prefix,
`https://example.fr/fr/about`. `<NuxtLinkLocale>` renders such a URL as an external link. Canonical
and hreflang always name each locale's home, absolutely. `/fr/about` on `example.com` is one 307
to `https://example.fr/fr/about`, with no cookie: the destination drops its default's prefix
and writes the cookie, so the page takes at most two redirects (one under `always` and
`prefix-and-default`). The host the server read is the one the browser uses after hydration, so
the links do not change.

Limits:

- `switchLocalePath()` and `localePath()` can return an absolute URL; `navigateTo()` needs
  `{ external: true }` for it: `navigateTo(url, { external: /^https?:/.test(url) })`.
- `useLocaleRoute()(to, locale)` is `undefined` for a locale on another domain: its URL is no
  route of this app.
- In the browser, `setLocale()` to a locale this host does not serve is a document load of that
  locale's URL on its own host; on the server (where it writes no cookie), during hydration, inside a route middleware and for a
  page with no URL in that locale, and while a navigation is under way after its middleware ran, it
  changes the language on this host only.
- A `localeCookie.domain` shared by domains that serve different locales lets a visit to one
  domain overwrite the choice made on another.
- `domains` are compiled into the build, not runtime config: one build serves one set of hosts.
  Any other host (a staging or preview host) is an unknown host and works as without domains. To
  try the domains locally, list `*.localhost` hosts with the dev server's port
  (`a.localhost:3000`, `b.localhost:3000`): browsers resolve them to your machine.
- The domain defaults share one table of URLs without a prefix, so a root `[slug].vue` or
  `[...slug].vue` beside a translated page is a build error, as under `never`.
- A page is rendered for the host that asked. A page rendered once for every host stops the
  build: `nuxt generate` and a static preset (`domain_static`), a prerendered page
  (`nitro.prerender.routes`, the crawler, `routeRules` `prerender`) or a cached one (`routeRules`
  `swr`, `isr`, `cache`, `static`, inline `defineRouteRules` included) (`domain_shared_render`).
  The module reads Nitro's options as they are just before its build, so a rule another module
  adds is caught too. A cached render the build could not see arrives without a `Host`: it
  renders as without domains, and the server warns once. Under domains a shared render
  stands only on a path whose first segment, as written, is exactly `api` or starts with `_`
  (`/api/**`, `/_nuxt/**`, `/_ipx/**`), and only when no page's path or alias begins with that
  segment; every other rule is a build error, whatever server handler sits on its path. A page
  whose first segment is dynamic (`[slug].vue`, `[...slug].vue`, `[[lang]]/…`) or pages switched
  off take that exemption away (any path could be a page): cache inside the server handler instead
  (`defineCachedEventHandler`); for this check the module reads the final page records after every module's
  `pages:resolved`; on Nuxt below 3.14, which has no such hook, it sees the pages present when
  its own `pages:extend` hook runs: not a page a module listed after `@comvi/nuxt` adds.
- A shared cache in front of the app (a CDN) must key pages on the host, and on
  `X-Forwarded-Host` with `trustForwardedHost`.
- With `domains`, a page may be `false` for a locale that is no domain's default; for the top
  `defaultLocale` or a domain's default it stops the build (`domain_default_false`).
- In development the absolute URLs use the request's protocol; in production `https:`.

### The `Link` header: `alternateLinks`

```ts title="nuxt.config.ts"
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "de"],
    defaultLocale: "en",
    timeZone: "UTC",
    alternateLinks: { origin: "https://example.com" },
  },
});
```

The server sets a `Link` header with one `rel="alternate"; hreflang` per locale and `x-default` on
every page response the route middleware lets through: not on its redirect, its own 404 (a page
`false` in the locale, a page outside i18n under a prefix) or a page outside i18n. Without
`domains` it needs your origin: the header is never built from a request header. With `domains`
write `alternateLinks: true`: each URL is on its locale's home. The middleware does not know the
final status: a page that throws its own error (`createError`) keeps the header on that
response; a path no page matches gets none. For alternates on a 200 only, or with translated
parameter values, use `useLocaleHead()`. Under `never` without domains one URL serves every locale,
so there is no header. The header is sent only while it fits in 4,096 bytes (nginx's default
proxy buffer is 4 KB): the value holds the URL once per locale, so a long path with many locales
gets none, and `useLocaleHead()` still lists the alternates in the page. The header carries
alternates only, never a canonical: under `prefix-and-default`, where `/en/about` and `/about` both
answer 200, set the canonical with `useLocaleHead()`.

### Build errors of these keys

| Code                    | When                                                                                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prefix_value`          | a `localePrefixes` value is not one segment after `/`                                                                                                                 |
| `prefix_taken`          | a prefix is another locale's code or prefix (without case)                                                                                                            |
| `page_not_object`       | `localePrefixes` is not an object of locales                                                                                                                          |
| `domain_entry`          | a `domains` entry is not an object (a missing `domain` is `domain_host`, an empty `locales` is `invalid_type`, a missing `defaultLocale` is `default_locale`)         |
| `domain_host`           | a `domain` is not a host with an optional port (no scheme, path, `@`, the scheme's own port; non-ASCII in punycode)                                                   |
| `domain_duplicate`      | two entries have one host (without case)                                                                                                                              |
| `domain_missing`        | a locale is in no domain                                                                                                                                              |
| `domain_default_false`  | a page is `false` for the top default or a domain's default                                                                                                           |
| `domain_static`         | `domains` in a static build: `nuxt generate`, a static preset                                                                                                         |
| `domain_shared_render`  | `domains` with a prerendered or cached route of a page (`routeRules` `prerender`, `swr`, `isr`, `cache`, `static`; `nitro.prerender`)                                 |
| `unknown_locale`        | a `domains` entry or a `localePrefixes` key names a locale that is not in `locales`                                                                                   |
| `default_locale`        | a domain's `defaultLocale` is not one of its `locales`                                                                                                                |
| `unknown_key`           | a `domains` entry or `alternateLinks` has a key it does not take                                                                                                      |
| `later`                 | `domains[].localePrefix`: a prefix mode per domain is not supported                                                                                                   |
| `trust_without_domains` | `trustForwardedHost` without `domains`                                                                                                                                |
| `prefix_page`           | a page's path begins with a locale's prefix (its custom prefix, else its code); under `never`, with a locale's code                                                   |
| `prefix_reserved`       | a prefix or code the route middleware leaves alone (`api`, `_nuxt`, one starting with `__nuxt`), in any app: a locale coded `api` needs a custom prefix               |
| `locale_page`           | a page with a parameter named `locale` (`[locale].vue`, a `[locale]/` directory): the module adds the prefix itself                                                   |
| `link_origin`           | `alternateLinks` without `{ origin }` and without `domains`, or `origin` with `domains`, or an origin with a path or the scheme's own port                            |
| `invalid_value`         | `alternateLinks` or `trustForwardedHost` of another type                                                                                                              |
| `layer_merge`           | an array option (`locales`, `namespaces`, `localeDetection.order`, `domains`, …) or one `pathnames` or `localePrefixes` key set in two layers, even to the same value |

The table names the errors these keys are most likely to meet, not all of them. Every message
names the entry and the rule it breaks.

## Caching and security

- **Caching.** A redirect of the route middleware and its cookie depend on the locale cookie and
  `Accept-Language`, not on the URL alone: a shared cache must not store them for everyone. With
  `domains` a CDN must also key pages on the host (see Domains).
- **Untrusted paths.** A path you pass to a link or redirect helper (`useLocalePath()`,
  `<NuxtLinkLocale>`, `navigateTo(localePath(…))`) is normalised to a same-origin path under the
  locale's prefix: dot segments are resolved as a browser resolves them, `%2e%2e` included, so
  `/..//evil.com` is `/de/evil.com`. An absolute URL keeps only the schemes `http:`, `https:`,
  `mailto:` and `tel:`; any other (`javascript:`, `data:`) and an origin-less URL that leaves
  the site (`//evil.com`, `\\evil.com`, `/\evil.com`) give `""`, an inert link. An absolute `http:` or
  `https:` URL is kept as written, another site's included. Still validate untrusted input (a `?next=` parameter) against
  the pages you expect.

## Layers

A layer can give the app its i18n factory, pages and `comvi` options:

```ts title="layers/base/nuxt.config.ts"
export default defineNuxtConfig({
  comvi: {
    trailingSlash: true,
    redirectStatusCode: 308,
  },
});
```

`comvi.i18n.ts` is looked up in each layer's source directory, then its root, in Nuxt's layer
order: the app first, then the layers it extends. The first one found is the factory; factories
are not merged, so a layer's `comvi.i18n.ts` runs only when the app has none.
`comvi.i18nModule` is resolved against the app's directories, whichever layer sets it: it cannot
name a layer's file. Nuxt merges the layers' `comvi` options: the app's value wins for a single
value (`defaultLocale`, `trailingSlash`, `localeDetection.redirectOn`), and objects merge field
by field. Nuxt concatenates arrays, so an array from two layers would become a value neither
layer wrote (`localeDetection.order: ["cookie"]` in the app plus a layer's order would detect by
`Accept-Language` too): every array option (`locales`, `namespaces`, `fallbackLocale` as a list,
`localeDetection.order`, `domains`) set in two layers stops the build (`layer_merge`, naming the layers),
even when both write the same list; set it in one layer. `comvi.pathnames` and `comvi.localePrefixes` keys merge across layers, each key from one layer. A layer's pages are pages of the app: `comvi.pathnames` can name them, and
every build check above sees them.

## What is public

`@comvi/nuxt` is the one package the app installs: it brings the core and `@comvi/vue` at its own
version. It has two entry points:

- `@comvi/nuxt`, the Nuxt module: `modules: ["@comvi/nuxt"]` in `nuxt.config.ts`, run at build
  time in Node;
- `@comvi/nuxt/i18n`, the runtime entry for the app's `comvi.i18n.ts`: `defineI18nOptions`,
  `cdn`, `api`, `createCatalogStore`, `devtools` and the formatters.

A component imports nothing: `useI18n()`, `useFormat()`, the routing composables, `<T>` and
`<NuxtLinkLocale>` are auto-imported. The package exports no other path; the files the module
registers with Nuxt are internal.

Public: the `comvi` options, `comvi.i18n.ts` with `@comvi/nuxt/i18n`, the
auto-imports (`useI18n`, `useFormat`, `useLocalePath`, `useSwitchLocalePath`, `useLocaleRoute`,
`useLocaleHead`, `useLocaleParams`, `useLocales`, `useTranslation` in Nitro routes), `<T>`,
`<NuxtLinkLocale>`, `$t`, `nuxtApp.$i18n` (the instance), the types exported from `@comvi/nuxt`,
the build error codes, the `comvi_locale` cookie and the `x-comvi-catalog` header. Not public:
`nuxtApp.payload.comvi` (the server's handover), the `#build/comvi.*` and `#comvi/*` modules the
module generates, and its two global route middleware, `comvi-start` and `comvi`. An app never
names them, and gives neither name to a middleware of its own. The module puts `comvi-start`
first, before Nuxt's `validate` and the app's own global middleware: a middleware of the app
cannot run before it.

## Compatibility

The server side is verified on Nitro's Node presets (`node-server`, and `nuxt generate`); edge
presets are not verified.

`@comvi/vue` needs Vue 3.5: an app whose lockfile still holds Vue 3.4 updates `vue` first.

Nuxt 3 starts at Nuxt 3.12.3. Earlier Nuxt 3 releases render no page with a current Rollup (Rollup 4.22 or newer, which Nitro installs today), and 3.12.0–3.12.2 send a percent-encoded URL written in lower case to a double-encoded one.

On Nuxt 4.0.0, add a `nitropack` override first (`pnpm.overrides`, npm `overrides` or Yarn
`resolutions`): `"nitropack": "2.12.9"`. That is the configuration the module is tested with on Nuxt
4.0.0 ([Compatibility](https://comvi.io/docs/i18n/compatibility)).

With two copies of the core in one app (two versions, or one version installed twice) nothing fails
at import: an error that names both versions is thrown when an instance created by one copy
reaches code of the other.

## Limits

[Limits](https://comvi.io/docs/i18n/limitations) lists what Comvi i18n does not do. Among its
entries:

- [`{count, number}` and `{when, date}` are not message syntax](https://comvi.io/docs/i18n/limitations#no-number-date-args): format the value with `useFormat()` and pass the result as a plain param.
- `routeRules` `swr` or `cache` on a page: Nitro renders it once, without the visitor's cookie,
  `Accept-Language` or host, and serves that render to everyone until it expires; use them only
  on a page whose URL names its locale (with `domains` they are a build error). The re-render a
  stale page triggers is [not verified](https://comvi.io/docs/i18n/limitations#nuxt-swr).
- [`isr` on a platform that honours it, `ssrStreaming` and non-Node Nitro presets (Cloudflare,
  Vercel Edge, Netlify Edge) are not verified](https://comvi.io/docs/i18n/limitations#nuxt-unverified);
  `nuxt generate` is (above).
- A page whose locale comes from the cookie or `Accept-Language` (the root `/`, any unprefixed
  URL under `always`, every URL under `never`) answers per visitor, and the module sends no `Vary`
  header: a shared cache must not store those pages, or must key them on `Cookie` and
  `Accept-Language`.
- The route middleware leaves `/api`, `/api/…`, `/_nuxt`, `/_nuxt/…` and `/__nuxt…` alone (a
  page at `/_nuxtfoo` is localized): a page under `pages/api/` answers `/api/x` unlocalized,
  while its locale routes (`/de/api/x`) are localized.
- `dateStyle` and `timeStyle` presets can render differently in Node and in the browser when their ICU
  data differ, which shows as a hydration mismatch: for a date rendered on the server, prefer explicit
  fields (`{ day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }`).
- [An error page renders in the locale of its own URL](https://comvi.io/docs/i18n/limitations#nuxt-error-page-locale).
- [A handed-over catalog replaces the browser's catalog of the same locale and namespace whole](https://comvi.io/docs/i18n/limitations#handover-replaces-slot), and [after a switch, a component inside a deactivated `<KeepAlive>` loads its namespace when it is activated again](https://comvi.io/docs/i18n/limitations#vue-keepalive).

Read next: the [Nuxt guide](https://comvi.io/docs/i18n/nuxt),
[Server-side rendering](https://comvi.io/docs/i18n/ssr) and
[Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
