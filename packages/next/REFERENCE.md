This is the reference of `@comvi/next` that the docs site presents at [comvi.io/docs/i18n/next](https://comvi.io/docs/i18n/next); the package README is [README.md](./README.md).

# @comvi/next reference

## What it does

- **Server and Client Components.** After a page or layout awaits
  `getI18n.bindServerHooks({ locale })`, its [Server Components](#in-a-server-component-usei18n-and-t)
  read with `useI18n()` and `<T>`. Client Components get the server's catalogs through
  `<I18nProvider>`.
- **An instance per render.** `getI18n()` creates the i18n instances of a render on the server;
  separate requests never share one.
- **Typed keys and params.** With the `types` option of `withComvi()` ([Typed keys](#typed-keys)),
  an unknown key or a missing param is a type error.
- **Locale routing.** [Locale prefixes](#locale-routing-navigate-not-setlocale) in the proxy (the
  middleware on Next.js 15), [localized pathnames](#localized-pathnames) and
  [domains](#domains); `getAlternates()` gives a page its
  [canonical and hreflang](#seo-canonical-and-hreflang) metadata.
- **Catalogs from anywhere.** A `loader` with dynamic `import()` of local JSON, or `cdn()`
  ([Load catalogs](#load-catalogs)).

## Install

```bash
npm install @comvi/next
# Peers: next ^15.5.29 || ^16.4.5, react ^19
# Node 22 or newer
```

## Setup

Define the routing, create `getI18n()`, and wrap the layout in `<I18nProvider>`. From a new
`create-next-app` project (Next.js 16 or 15, App Router, `src/` directory): the scaffold's root
layout and home page are replaced by the ones below under `src/app/[locale]` (to keep the
scaffold's styles, import `../globals.css` in the new layout):

```bash title="Terminal"
npx create-next-app@latest my-app --ts --app --src-dir
cd my-app
npm install @comvi/next
rm src/app/layout.tsx src/app/page.tsx
```

The locales, in `src/i18n/routing.ts` (plain data: the middleware imports it too):

```ts title="src/i18n/routing.ts" check=group=next-1
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({ locales: ["en", "uk"], defaultLocale: "en" });
```

The one place for the settings, in `src/i18n/server.ts` (server only; `timeZone` is required):

```ts title="src/i18n/server.ts" check=group=next-1
import { createGetI18n } from "@comvi/next";
import { routing } from "./routing";

export const getI18n = createGetI18n({
  ...routing,
  fallbackLocale: "en",
  timeZone: "UTC",
  loader: async (locale, ns) =>
    (ns === "default"
      ? await import(`../locales/${locale}.json`)
      : await import(`../locales/${ns}/${locale}.json`)
    ).default,
  onError(error) {
    if (error.code === "load_failed")
      console.error(`No catalog for ${error.locale}/${error.ns}`, error.cause);
  },
});
```

The browser instance's own functions — its `onError`, `plugins`, `loader` and `missing`, apart from
the server's above — go into `<I18nClientOptions>` in a `"use client"` module,
rendered above the outermost `<I18nProvider>` (a hook may compute them there).

`withComvi()` in `next.config.ts` writes the routing the browser reads into `.comvi/`
([how](#withcomvi-and-comvi)). Add `.comvi/` to `.gitignore`. On Next.js 16:

```ts title="next.config.ts" check=group=next-1
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({ cacheComponents: true });
```

On Next.js 15 the last line is `export default withComvi()({});`: Next 15 has no top-level
`cacheComponents`, and its config check warns about the key.

The layout hands the request's catalogs to the browser, in `src/app/[locale]/layout.tsx`. With
locale routing the provider comes from `@comvi/next/navigation`:

```tsx title="src/app/[locale]/layout.tsx" check=group=next-1
import { I18nProvider } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";

// Every locale's pages are prerendered (required under `cacheComponents`, which create-next-app 16 turns on).
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function Layout(props: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  // Binds the locale of the server useI18n() and <T> under this layout (each page binds too).
  const { i18n, dir } = await getI18n.bindServerHooks({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <I18nProvider i18n={i18n} routing={routing}>
          {props.children}
        </I18nProvider>
      </body>
    </html>
  );
}
```

A first page, `src/app/[locale]/page.tsx`, and its catalogs:

```tsx title="src/app/[locale]/page.tsx" check=group=next-1
import { getI18n } from "@/i18n/server";

export default async function Home(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const { t } = await getI18n({ locale });
  return <h1>{t("home.title")}</h1>;
}
```

```json title="src/locales/en.json"
{ "home": { "title": "Hello" } }
```

```json title="src/locales/uk.json"
{ "home": { "title": "Привіт" } }
```

The proxy picks the locale of each request and keeps the URL in step with it: `src/proxy.ts` on
Next.js 16. Its `matcher` keeps files (`/favicon.ico`, `/robots.txt`, everything in `public/`),
`/api` and Next's own paths out of it; without one, a file's path is rewritten to a locale and
answers 404 (the middleware passes `/api` and `/_next` through by itself):

```ts title="src/proxy.ts" check=group=next-1
import { createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware(routing); // getI18n() without `locale` reads the locale it sets

export const config = { matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"] };
```

On Next.js 15 the same file is `src/middleware.ts`, importing from `@comvi/next/middleware`.

With `cacheComponents` (on in a create-next-app 16 project), a Client Component that reads the URL
(`usePathname()`, `useSwitchLocalePath()`, and `<Link>` with a `locale`) on a page that is
rendered per request goes inside `<Suspense>`; Next.js names the component when it is missing.

`getI18n({ locale })` answers `notFound()` for a locale outside `locales`, reads no request API and
returns the render's i18n instance for that locale and set of namespaces, its catalogs loaded: a
call with other namespaces in the same render gets another instance (in a Route Handler or a
Server Action, every call creates its own). The server `<I18nProvider>` hands the
browser data only: the catalogs, the locale, the time zone and the `fallbackLocale` and `formats`
settings, which win over the browser's. The server's loader and `onError` stay on the server.
`<I18nClientOptions>` goes ABOVE the outermost `<I18nProvider>` and takes exactly `onError`,
`plugins`, `loader` and `missing`: any other prop is ignored and a development build warns once,
naming it. They are read once, by the provider that creates the browser instance, when it creates
it; a development build warns once when `<I18nClientOptions>` is rendered below a provider.
A component that wraps `<I18nProvider>` types its props with `I18nProviderProps` (either provider),
`ServerI18nProviderProps` (the request's instance) or `ClientI18nProviderProps` (a browser
instance, not the request's; `loading`, `suspense`), or with `RoutedI18nProviderProps` of
`@comvi/next/navigation` (the request's instance and `routing`). The `<I18nProvider>` of
`@comvi/next` takes no `routing`: a development build throws `COMVI_ROUTED_PROVIDER`, naming
`@comvi/next/navigation`. The server `<I18nProvider>` takes no `loading` or `suspense`: its payload
renders at once, and a namespace still loading shows its own placeholder through
`useI18n(ns).isLoading`.

### Cache Components (`cacheComponents: true`)

`create-next-app@16` turns on Cache Components. The setup above, with its local catalogs, builds
under it as written: its `[locale]` layout lists the locales with `generateStaticParams`, as Next
requires of a root parameter. A `cdn()` loader also needs the `next: { revalidate }` option, or
`next build` fails with "uncached or runtime data during prerendering"
([Load catalogs](#load-catalogs)).

A server-rendered relative time is the request's time. The request's instance takes that clock
from `performance` (`timeOrigin + now()`), not `Date.now()`, which a prerender under
`cacheComponents` may not read; under it a relative time rendered on the server is the
prerender's time until the page hydrates. `createGetI18n` takes no `now`: it runs once per
server, so a clock given there would be every request's.

### `withComvi()` and `.comvi/`

`withComvi()` in `next.config.ts` writes the routing the browser reads into `.comvi/`, from
`src/i18n/routing.ts` or `i18n/routing.ts` next to `next.config.ts` (another file is
`withComvi({ routing: "./path.ts" })`). The app's directory is the one the `next` command runs
(`next build apps/web`, else the working directory), even when `withComvi()` is called in a
shared config module elsewhere. It returns the function form of the config, which Next
calls with the phase: `next dev` writes `.comvi/routing.js` and rewrites it when the routing file
or a file it imports changes; `next build` writes `.comvi/routing.<hash>.js`, one file per routing,
and keeps the ten most recent; `next start` reads nothing. The routing file runs in plain Node, its
TypeScript compiled with Next's own compiler, whatever `typescript` the app installs: it imports
`@comvi/next` and the app's own files by relative path, without a path alias. On Next 15, the
callback a field decorator adds with `context.addInitializer` does not run in the routing file or
the files it imports (Next 16 runs it). A routing that
reads `process.env` gets the values when `next build` or `next dev` starts; the development build warns when the browser's routing differs
from the server's. With `pathnames`, `next build` writes the map as a lookup table that the first
page load downloads, and it grows with the map. Without
a `pathnames` entry (`pathnames` absent or `{}`) and without `domains`, `next build` gives the
browser a smaller routing core; any entry, even `{ "/about": {} }`, keeps the full one. Each
`next build` decides this again from the routing it reads. That core cannot resolve `pathnames`:
in such a build, a second routing with `pathnames` used in the browser (`createGetPathname()` of
another `defineRouting()` in a Client Component) throws `COMVI_PREFIX_CORE_TABLE` instead of
returning a URL without its slug. `next dev` throws the same error in the browser, so you see it
before you build. Use such a routing on the server, or give the app's routing file the
`pathnames`.

## Use in components

A Server Component calls `const { t } = await getI18n({ locale, ns: "account" })` for the namespaces
it needs, or reads with `useI18n()`, `<T>` and `useLocale()` under its page's `getI18n.bindServerHooks({ locale })`
([below](#in-a-server-component-usei18n-and-t)); a tag handler goes to `t()` as a param,
`t("terms", { link: (chunks) => <a href="/terms">{chunks}</a> })`. The handler receives the
tag's content as a React node, not a string. A page that needs more namespaces
than its layout wraps its content in its own `<I18nProvider i18n={i18n}>`. A Client Component reads
with `useI18n(ns)`, `<T>`, `useLocale()` and `useFormat()`, and reads the catalogs the server
handed over without loading them again. A namespace no server provider handed over loads in the
browser through the `loader` of `<I18nClientOptions>`, and without one it is not ready
([Server and Client Components](https://comvi.io/docs/i18n/guides/next-server-client)).
A Server Component formats with the root's functions and the request's instance:
`const { i18n } = await getI18n({ locale })`, then `formatNumber(i18n, 1234.5)` (also
`formatCurrency`, `formatDate`, `formatDateRange`, `formatRelativeTime`, `formatList`,
`displayName`); a Client Component uses `useFormat()`.

With `src/locales/account/en.json` (`{ "title": "Account" }`, with a `uk.json` beside it) and a page that loads it
(`const { i18n } = await getI18n({ locale, ns: "account" })`, then
`<I18nProvider i18n={i18n}><Title /></I18nProvider>`), this component renders the title:

```tsx title="src/app/[locale]/account/Title.tsx" check=group=next-1
"use client";
import { useRouter } from "next/navigation";
import { useI18n } from "@comvi/next";

export function Title() {
  const { t, isReady } = useI18n("account");
  const router = useRouter();
  if (!isReady) return <button onClick={() => router.refresh()}>Not available. Retry</button>;
  return <h2>{t("title")}</h2>;
}
```

### In a Server Component: `useI18n()` and `<T>`

**The rule: in every page and layout under `[locale]`, call
`await getI18n.bindServerHooks({ locale })` instead of `getI18n({ locale })`.**

`useI18n()`, `useLocale()` and `<T>` then work in a Server Component too, with the same arguments
and props as in a Client Component. `getI18n.bindServerHooks({ locale, ns? })` is `getI18n()` that
also binds: it returns what `getI18n()` returns, and its locale is the one those hooks render in
this request, its namespaces the only ones they read. `locale` is required, the route's
`[locale]` param. Plain `getI18n()` calls (a preview, a switcher's labels, `generateMetadata`,
another locale) never register a locale or a namespace for the hooks. A component file without
`"use client"` is then a Server Component under a Server Component and a Client Component under a
Client Component, and renders the same text on both sides:

```tsx title="src/app/[locale]/about/Heading.tsx" check=group=next-1
import { T, useI18n } from "@comvi/next";

export function Heading() {
  const { t } = useI18n();
  return (
    <>
      <h1>{t("home.title")}</h1>
      <T i18nKey="terms" link={(chunks) => <a href="/terms">{chunks}</a>} />
    </>
  );
}
```

```tsx title="src/app/[locale]/about/page.tsx" check=group=next-1
import { getI18n } from "@/i18n/server";
import { Heading } from "./Heading";

export default async function About(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await getI18n.bindServerHooks({ locale }); // the locale of useI18n() and <T> below
  return <Heading />;
}
```

A page that is not async calls `use(getI18n.bindServerHooks({ locale: use(props.params).locale }))`.

- **Bind in the page or layout component itself**, with that route's `[locale]` param, before it
  returns its elements. The hooks render only the bound locale, and the library cannot check a
  binding against the URL: a binding of a locale that is not the route's, or one made outside the
  page or layout, renders that locale. `locale` must be a non-empty string; anything else throws
  before any request API is read.
- **A page or layout that uses the server hooks without its own binding is unsupported.** Next.js
  renders a page and its layout independently, and a client navigation renders the page without
  its layout. Without its own binding such a page may build, render or throw, differently per
  request and between `next dev` and `next start`. With no binding before the component, the
  server hooks throw
  ``[@comvi/next] `useI18n` in a Server Component renders the locale bound by getI18n.bindServerHooks({ locale }), and nothing has bound one before this component: …``.
- **Do not bind in `generateMetadata`.** Read there with `getI18n({ locale })`. A binding in
  `generateMetadata` can feed a page that does not bind and hide its missing binding, and a wrong
  locale bound there shows on a client navigation. `bindServerHooks()` in a Route Handler or a
  Server Action binds for no reader (no server hook renders there): use `getI18n()`.
- **A second binding of another locale or another `createGetI18n()` helper** in the same render
  rejects, and every server hook read after it throws. A binding of the same locale and helper
  adds its namespaces. To render another locale beside the hooks, read it with the `t` of
  `getI18n({ locale })` (a preview, a switcher's labels, `generateMetadata`), or in a Client
  Component.
- **On the server**, `t`, `T`, `has`, `locale`, `dir` and `i18n` are the binding's; `isLoading` and
  `isFetching` are `false` (nothing loads after a server render). `isReady` is `true` when a
  catalog of the namespace is usable, a fallback locale's too (as in the browser), and `false`
  after a failed load with no fallback catalog: then, as in the browser, `t` renders the key.
  `isFallback` is `true` when the text renders from a fallback locale's catalog alone, as in the
  browser.
  `setLocale()` throws synchronously (it returns no promise there): navigate to switch the
  locale; a component shared with the client must not call it during a server render. While a
  bound instance's locale differs from the binding (a `setLocale()` through any handle: within one render a
  plain `getI18n()` call of the same locale and namespaces returns the same instance), every read
  throws, a `t` kept from the hook included; once it is switched back, reads render again. A `t`
  kept past its render (a module-level callback) throws in any other render. `i18n` is the
  instance itself: its `i18n.t()`, `add()` and `load()` are not checked by the hooks (an `add()`
  through a plain call that returns the same instance changes their text), and a per-call
  `locale` or the fallback chain renders another language on purpose, as in the browser.
- **Only what a binding loaded.** The hook's namespace, `<T ns>` and a per-call
  `t(key, { ns })` (the params' own `ns`) read the namespaces bindings loaded (with the
  `namespaces` option's); nothing loads during the render, and `i18n.load(ns)` does not count. A
  page that renders `useI18n("account")` binds with
  `await getI18n.bindServerHooks({ locale, ns: ["default", "account"] })`. Any other namespace
  throws, in an async component and in one that is not:
  ``[@comvi/next] `useI18n("account")` in a Server Component: no binding call of this request has loaded the namespace "account" before this component: …``.
  What reaches Client Components does not change: the catalogs of the instance a server
  `<I18nProvider i18n>` hands over (the layout's, or a page's own provider).
- **`not-found.tsx`** gets no `params`. `app/[locale]/not-found.tsx` (Next.js renders it for
  `notFound()` inside `[locale]`) renders inside the layout's provider: make it a Client
  Component that reads with `useI18n()`. As a Server Component it would read with the `t` of its
  own `await getI18n()`, which reads the request (the middleware's locale): under Cache
  Components every page of the segment is then partially prerendered instead of static. The
  root not-found (`app/global-not-found.tsx`, below) is a scope of its own.
- **A `"use cache"` function** has a scope of its own: it binds itself,
  `await getI18n.bindServerHooks({ locale })`, with `locale` among its arguments (part of the cache
  key), before the server hooks read.
- **`getI18n()` stays the form** for an async component that reads nothing else (its `t` waits
  for the catalogs), `generateMetadata`, Route Handlers and Server Actions. In a Route Handler, a
  Server Action, a metadata route (`sitemap.ts`, `robots.ts`), `generateStaticParams` and the
  middleware, which run outside React's render, every `getI18n()` call creates its own instance
  and loads its catalogs again: call it once per request and pass its result along. A
  `"use cache"` function is a render of its own: it does not share the page's instance.
- `useFormat()` and the routing hooks stay client-only: in a Server Component, format with the
  root's functions and the `i18n` of `getI18n()`.

Text that only a Server Component renders is not editable with the in-context editor
([Limits](#limits)).

### Nested providers

A nested `<I18nProvider>` JOINS the instance of the provider above it while its locale is the one
that provider renders now: it hands its catalogs into that instance, never a locale, and shares its
options. Otherwise it OWNS an instance of its own, isolated. The rule holds on every render, and
only a change between joining and owning remounts the nested provider's subtree:

- joined → own (it moves to another locale, or the ancestor moves and it does not): its subtree
  remounts with an instance of its own;
- own → joined (it reaches the locale the ancestor renders): its instance is released and its
  subtree remounts inside the ancestor's. With the root on `en` and a nested provider on `de`,
  both moving to `fr` is this case: the nested subtree remounts;
- own → own (with the root on `en`, a nested provider `de` → `fr`) and joined → joined (a
  whole-app switch, both payloads together): the provider remounts nothing; the owner switches its
  instance's locale.

A remount loses the subtree's local state, focus and scroll. Next.js itself remounts the `[locale]`
layout when the segment's param changes (seen on Next 15 and 16), so on a whole-app switch by URL
the state under it resets anyway; that the provider remounts nothing shows with locale routing by
cookie and on `router.refresh()`. Two payloads with the same slot (locale, namespace): the one that
arrived later wins; arriving together (the first load, `router.refresh()`), the inner provider's
wins. A `null` slot of a joined provider (a catalog that failed on the server) keeps a catalog the
instance already has: after a `router.refresh()` in which a joined page's namespace failed, Server
Components show the fallback text while Client Components keep the catalog they had until a full
reload. With no catalog in the instance, the pair counts as failed and the browser does not request
it until `i18n.load(ns)`. Catalogs a joined provider handed in stay in the shared instance after it
unmounts, so the catalogs of visited pages accumulate there.

Under a joined provider, check a key with `has` from `useI18n(ns)`, not with `i18n.has()`. The
instance gets the page's catalogs only at commit, so on the server and in the first browser render
`i18n.has()` does not see them yet. `has` reads what the render shows: `has(key)` agrees with what
`t` renders, and `has(key, { fallback: false })` checks the exact locale only.

An instance belongs to the provider that created it. The plugins of `<I18nClientOptions>` are set
up on the OUTERMOST provider's instance only: a nested provider that owns an instance (a preview in
another locale) gets `onError`, `loader` and `missing` but no plugin, so its switches never write
the locale cookie through `persist()`. Plugins are set up when that provider commits, before the
effects of the components below it (`useLayoutEffect` and `useEffect` alike), and torn down when React disconnects its effects (Strict Mode
in development and `<Activity>` set them up again on the same instance); a render React discards
sets up nothing and loads nothing; plugins never run on the server. The instance itself is created in render, so what
its creation reports — an invalid server `fallbackLocale` — reaches the browser `onError` from that
render, also from one React then discards. The browser instance pins no namespace: a namespace
loads when a component holds it with `useI18n(ns)`, and only with a `loader`. A load in flight when
the provider unmounts may finish; nothing reads it.

In Next.js the locale is the URL: switch it by navigating. `detect()` in `<I18nClientOptions
plugins>` is not set up (a development build warns once): detect in middleware,
`createMiddleware({ ...routing, localeDetection })`. The built-in detector is told by its identity, not its name: renamed it is
still left out, and a plugin of your own named `detect` is set up. `persist()` and `devtools()`
work as usual. `setLocale()` on the instance a
Next provider owns switches that instance only, and a development build warns once.

With a Comvi project, `devtools()` in the `plugins` of `<I18nClientOptions>` is the hook of the
[in-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor): it loads the editor
only when the browser extension asks, so it can stay in the deployed app.

A Client Component of the layout (a sibling of the page) that reads a namespace only the page's
provider brings renders its keys in the server HTML: the page's catalogs reach the shared instance
when the page's provider commits in the browser, after hydration, and the text then replaces the
keys. Load that namespace in the layout too (`getI18n({ locale, ns: ["default", "account"] })`).

### Server or client: the build decides

TypeScript does not tell a Server Component from a Client Component: the root declares both
builds, so `useI18n()`, `useLocale()` and `<T>` take the same arguments on both sides and work on
both ([In a Server Component](#in-a-server-component-usei18n-and-t)). `useFormat()`,
`useLocalizedRouter()`, `usePathname()` and `useSwitchLocalePath()` (of `@comvi/next/navigation`) are client-only: imported into a
Server Component they type-check and build, and throw when the component renders:
``[@comvi/next] `useFormat` is a Client Component hook: add "use client" at the top of this file, or read with getI18n() in a Server Component``.
`createGetI18n` and `createRedirect` are exported by the server build only: a Client Component
that imports one finds no such export, and the build fails or the page does when it renders.
`persist()` and `devtools()` called in a Server Component
throw an error that says to pass them to `<I18nClientOptions plugins>`; `detect()` throws that Next.js
detects the locale in middleware. So does a shared module
without `"use client"` that calls `detect()` or `persist()` at module level: when the server
imports it, the import fails.

Messages are ICU: with `"cart": "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}"`,
`t("cart", { count })` renders `Your cart is empty`, `1 item` and `3 items` for a `count` of 0, 1
and 3, on the server and in the browser alike.

## Report errors with `onError`

`onError` receives every problem as an object with a `code` (`load_failed`, `missing_key` and
others) and the `locale`, `ns` and `key` it concerns. Without it, a development build prints
problems to the console and a production build prints nothing. `onError` reports and changes nothing
else: when a catalog fails, `getI18n()` still resolves and `t()` renders the `fallbackLocale`'s text
or, with no catalog at all, the key. The `onError` of `src/i18n/server.ts` runs on the server; a
browser `onError` or `loader` goes into `<I18nClientOptions>`
([Server and Client Components](https://comvi.io/docs/i18n/guides/next-server-client)).

## Retry with `router.refresh()` or `load()`

The browser receives a catalog that failed on the server as failed and does not ask for it:
`useI18n(ns).isReady` is `false` when no catalog of `ns` came with the payload, and `Title` renders
its retry button. `router.refresh()` renders the route again in a new request, which calls the
loader again. `i18n.load(ns)` retries in the browser only when you gave the browser a `loader`.
Server code reads no `i18n.ready`: `getI18n()` waits for the catalogs it needs.

## Typed keys

Typed keys come from JSON catalogs: `src/locales/<locale>.json` is the `default` namespace,
`src/locales/<namespace>/<locale>.json` the others. In `next.config.ts`, import `withComvi` from
`@comvi/next/plugin` and pass `types`:
`export default withComvi({ types: { from: "./src/locales", sourceLocale: "en" } })({})` (an app
without typed keys or locale routing needs no `withComvi()`). `next dev`
writes `src/types/i18n.d.ts` and rewrites it when a catalog changes; `next build` writes it once,
before Next type-checks. For `{ "greeting": "Hello, {name}!" }` in `src/locales/en.json` the file
reads, after a header comment:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=next-typed
import '@comvi/next';

declare module '@comvi/next' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

From then on, a key that is not in the catalog is a type error, in `t` of `getI18n()` and of
`useI18n()`, and in `<T i18nKey>`:

```tsx title="src/app/[locale]/Greeting.tsx" check=group=next-typed check=expect-error=TS2345
"use client";
import { useI18n } from "@comvi/next";

export function Greeting() {
  const { t } = useI18n();
  return <h1>{t("greting", { name: "Alice" })}</h1>; // "greting" is not a key
}
```

A param the message uses is required too. A misspelt namespace literal is an error in
`getI18n({ ns })`, `useI18n(ns)`, `t(key, { ns })`, `i18n.load()`, `add()`, `has()` and each entry
of the `namespaces` array. A name held in a `string` passes `load()`, `add()`, `has()` and
`namespaces` unchecked, and so do options typed `I18nOptions` before the call
([limit](https://comvi.io/docs/i18n/limitations#namespace-typos-config)). Catalogs with no
`default` namespace take `getI18n({ ns: "<namespace>" })` and `useI18n("<namespace>")`: the bare
calls are type errors there. The check is on a direct call: the function passed itself as a callback typed `() => …` is not checked. Options typed `any` as a whole show no namespace: write `getI18n<"shop">(options)`.
A wrapper hook types its namespace with `NsArg`: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`. A wrapper's `t` is typed `UseI18n<"shop">["t"]`, the `t` that `useI18n("shop")` returns.

## Load catalogs

The loader in Setup imports the catalogs bundled with the app. For JSON files on a server or a CDN,
`cdn(url)` from `@comvi/next` fetches `<url>/<locale>.json` and `<url>/<ns>/<locale>.json`
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)). The Comvi
platform serves its catalogs in this layout ([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

### `messages` beside `loader`

An inline catalog (`messages`, or `add()` on an instance) switches off loading for its own pair of
locale and namespace, and for nothing else: the loader is never asked for that pair, while other
namespaces of that locale and the same namespace in other locales still load. So do not inline a
catalog the loader should load. For a bundled catalog that is used when the CDN does not answer, pass
`cdn()` a `fallback`: it is a bundled copy, not a base that the CDN's catalog is laid over
([limit](https://comvi.io/docs/i18n/limitations#messages-and-loader)).

```ts check=group=next-1
// In src/i18n/server.ts, a cdn() loader in place of the import() one:
import { cdn } from "@comvi/next";

export const loader = cdn("https://cdn.example.com/i18n", {
  // Next's fetch cache: ask the CDN again after 60 seconds.
  next: { revalidate: 60 },
  // keys: "<locale>", or "<locale>:<namespace>"
  fallback: { en: () => import("@/locales/en.json").then((m) => m.default) },
});
```

`next` is passed to Next's `fetch()`. `revalidate` is for how many seconds Next keeps a fetched
catalog; `false` sets no time limit. Under Cache Components the build needs one of the two. With
`next` the loader does not use a `store`: each load is a `fetch()` that Next's fetch cache answers
as `next` says.

## Locale routing: navigate, not `setLocale()`

The URL is the locale. `localePrefix` sets which URLs carry it: `"as-needed"` (the default:
`/about` for the default locale, `/uk/about` for the others), `"always"` (`/en/about` too),
`"never"` (no prefix: the cookie and `Accept-Language` decide) and `"prefix-and-default"` (below).
Switch by navigating (`<Link locale="uk">`, or
`useLocalizedRouter().push("/about", { locale: "uk" })`), not with `setLocale()`: a catalog that
fails for the new page is a failed load on the server. The middleware redirects (307) to the
locale prefix and remembers the locale in a cookie (on Next.js 16 the file is `proxy.ts` and the
import is `@comvi/next/proxy`). `localeCookie` is the cookie's name,
`{ name, maxAge, secure, sameSite, domain }`, or `false` for no cookie; unset, the cookie is
`comvi_locale` with `Path=/`, one year (`maxAge: 31536000`), `SameSite=Lax` and `Secure` (not on a
development server).
Under `as-needed` an unprefixed path other than `/` is the default locale's URL and records nothing
(Back or Forward to it from another locale's page records the default locale);
`localeDetection: { redirectOn: "all" }` makes it follow the cookie and `Accept-Language`. `localeDetection` is the middleware's option, not the routing's:
`createMiddleware({ ...routing, localeDetection: { redirectOn: "all" } })` in the proxy (or
middleware) file from Setup. An unknown option is an error (where it is checked: "Routing
configuration errors" below).

### The address bar after a switch

A switch navigates to the locale's prefixed URL (`/en/about`), and the middleware redirects it to
the public one (`/about` under `as-needed`). Next.js answers a switch back to a page the tab has
already shown from its client cache, without that redirect. The routed `<I18nProvider>` then puts
the public URL in the address bar itself, query and hash kept, with no extra history entry: after
a client navigation lands on a prefix the mode drops, the address bar shows `/about`. Under
`always` and `prefix-and-default`, a prefixed URL stays. A document that opens at such a URL (a
host without the middleware) gets the same replace, through Next.js's own history handling, so
Back and Forward stay in the page and the entry keeps the app's own `history.state`. Next.js
pushes `/en/about` before the provider replaces it, so a page-view tracker that reads the history can still see it, and
Next.js's own `usePathname()` changes from `/en/about` to `/about`: an effect keyed on it runs
twice. The `usePathname()` of `@comvi/next/navigation` is `/about` both times.

### Opt-in: `<MapCookieRule/>`

With `pathnames`, `<MapCookieRule/>` from `@comvi/next/navigation/extras` makes a client
navigation to another locale's page record that locale only where the middleware would (a page
with no URL in the cookie's locale keeps the cookie). Without it, every client navigation that
lands on another locale's prefixed URL records that locale. It ships only when the app imports it
(with webpack, importing either opt-in of `@comvi/next/navigation/extras` ships both), and takes
effect only while it is mounted: render it once under the routed `<I18nProvider>` in the `[locale]` layout,
before the header and `{props.children}` (it reads the values of the page being left before the next
page's `<LocaleParams>` gives its own):

```tsx title="src/app/[locale]/RoutingOptIns.tsx" check=group=next-1
import { MapCookieRule } from "@comvi/next/navigation/extras";

export function RoutingOptIns() {
  return <MapCookieRule />;
}
```

## SEO: canonical and hreflang

First, the site address, once: `metadataBase` in `src/app/[locale]/layout.tsx`. It is required:
`getAlternates()` returns paths (with `domains`, absolute URLs on each locale's home), and without `metadataBase` Next.js leaves them relative, with no
error or warning ([limit](https://comvi.io/docs/i18n/limitations#next-metadatabase)). With a
`basePath` in next.config, put it in `metadataBase` (`new URL("https://example.com/base")`):
Next.js joins its path to the alternates, and Comvi adds no base path to a path.

```tsx check=group=next-1
import type { Metadata } from "next";

export const metadata: Metadata = { metadataBase: new URL("https://example.com") };
```

Then each page names its path without the locale prefix, in `src/app/[locale]/admin/page.tsx`:

```tsx title="src/app/[locale]/admin/page.tsx" check=group=next-1
import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { routing } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: getAlternates(routing, { locale, href: "/admin" }) };
}
```

`getAlternates()` returns the canonical path in this locale, one hreflang per locale and `x-default`
(the default locale's path); with `localePrefix: "never"`, only `canonical`. With
`localePrefix: "as-needed"`, the default locale's unprefixed URL answers in the default locale to a
client that sends no locale cookie and no `Accept-Language`
([limit](https://comvi.io/docs/i18n/limitations#next-as-needed-default);
[Locale routing](https://comvi.io/docs/i18n/guides/next-routing)).

## Localized pathnames

`pathnames` gives a page another path in a locale. The key is the page's folder under
`src/app/[locale]`, as Next.js routes it (`[slug]`, `[...path]` and `[[...path]]` included, no
route groups); each value is the path in that locale, in readable text:

```ts title="src/i18n/routing.ts" check=group=next-pathnames
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/about": { de: "/über-uns" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/docs/[...path]": { de: "/doku/[...path]" },
  },
});
```

A value of a page with parameters keeps the key's shape and renames its literal segments only:
`/blog/[slug]` → `/artikel/[slug]`, not `/[slug]` or `/artikel/[slug]/x`. A page without
parameters may have any path (`/legal/privacy` → `/datenschutz`). The literal segments of a key
are folder names, so they use only `A–Z`, `a–z`, `0–9` and `.` `_` `~` `-` (`key_chars`); the
readable text (`/über-uns`, `/про-нас`) goes into the values.

`<Link href="/blog/hello">`, `useLocalizedRouter()`, `getPathname()` (what
`createGetPathname(routing)` returns: `export const getPathname = createGetPathname(routing)` in
`src/i18n/navigation.ts`) and `getAlternates()` take a
concrete path and return the locale's path: `/de/artikel/hello`. `usePathname()` returns the
canonical path with the values in it: `/blog/hello` on `/de/artikel/hello`.

### The `<Link>` contract

`<Link>`, `useLocalizedRouter()` and `getPathname()` take the same `href`:

- a key of `pathnames` or a path without a locale prefix (`"/about"`, `"/blog/hello"`, with its
  query and hash): the page's path in the link's locale;
- `{ pathname, params, query, hash }`: a `pathname` that is a key with brackets is a template
  (below); `query` and `hash` are written by Next.js (`{ q: "a b" }` is `?q=a+b`);
- anything else goes to Next.js as written: an explicit external URL (below), a relative href
  (`about`), and a URL that already has a locale's prefix (`/de/über-uns`).
  A development build warns when that prefix is another locale's than the link's, and when a
  path is another locale's path of a page (`/über-uns` from English is prefixed as written).

One rule decides every URL that `<Link>`, the router, `getPathname`, `redirect` and
`useSwitchLocalePath` write:

- **Explicit external URLs go as written**: a string that is an absolute URL with the scheme
  `http:`, `https:`, `mailto:` or `tel:` (`"https://example.com/a"`), and an object with such a
  `protocol` and a `host` or `hostname`. Any other scheme (`javascript:`, `data:`, `ftp:`,
  `file:`, a custom one) has no URL, even written explicitly.
- **Everything else stays on your site.** Its final URL is resolved as a browser resolves it
  (leading spaces and controls dropped, tabs and newlines ignored, `\` read as `/`), on an `http:`
  and on an `https:` page. A URL that would leave the page's origin has no URL: `"//evil.com"`,
  `"\\evil.com"`, `{ pathname: "https:\\evil.com" }`, `{ pathname: "http:evil.com" }`, and
  an object with a `host` but no `protocol`. An object whose `pathname` is not a string has no
  URL either.

No URL means: `<Link>` renders the inert link, `push`, `replace` and `prefetch` do nothing,
`getPathname` and `useSwitchLocalePath` return `""`, and `redirect` throws `no_url`. A
development build warns once with `COMVI_OFF_ORIGIN_HREF` (never printing the href). Dot segments are resolved as a browser resolves them, `%2e%2e` included, and
a leading run of slashes left after them is one slash, so `/..//evil.com` is `/de/evil.com` and no
`..` leaves the locale's prefix. A string href is text: `[` and `]` in it are characters, never
parameters.

The middleware rewrites `/de/artikel/hello` to the page's folder and redirects `/de/blog/hello`
there, once: when a static page owns the canonical path (`/news/sale` beside `/news/[id]` → de
`/neu/[id]`), `/de/neu/sale` goes straight to the static page's German path. A path the map does
not know is left as it is.

**The middleware knows only the pages in `pathnames`.** A page folder whose path a mapped page's
URL can produce is listed, or Next.js's file router decides: with `/blog/[slug]` → de
`/artikel/[slug]`, a folder `blog/new` is listed (`"/blog/new": {}`, or with its own German path),
or `/de/artikel/new` shows it under the blog page's URL; a folder `artikel/help` is listed so that
`/de/artikel/help` shows it and not the blog page:

```ts check=group=next-pathnames-list
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/new": { de: "/artikel/neu" },
    "/artikel/help": {},
  },
});
```

Do not list a root catch-all (`app/[locale]/[...slug]`): unlisted, it still answers every path
nothing else does, while listed it answers another locale's slugs too (`/en/über-uns` stops
redirecting to `/about`).

A map that would give one URL two pages is an error, so every URL has one answer in the browser,
in the middleware and in Next.js's own router: two pages of the same rank that match the same URLs
(`overlap`), a page that a longer one always outranks (`optional_shadow`), a translation that moves
or renames a parameter (`shape`), and, with `localePrefix: "never"`, where every locale shares one
set of URLs, two pages of two locales at one path (`unprefixed_overlap`, `unprefixed_shadow`).

The documented matcher skips a path with a dot in any segment (a file: `/favicon.ico`,
`/v1.2/docs` too), so the middleware never sees `/de/artikel/node.js` (a slug with a dot); a
development build warns about a `pathnames` key or value whose own literal segment has a dot. Let
the paths you need through with a second matcher entry:

```ts title="src/proxy.ts" check=group=next-pathnames
import { createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)", "/:locale/artikel/:path*"],
};
```

With a `basePath` in next.config, add `"/"` to the matcher: without it the middleware may not run on
the base path's root (`/base/`).

### Pages outside i18n and locales switched off: `false`

```ts title="src/i18n/routing.ts" check=group=next-c1
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: {
    "/admin/[[...path]]": false,
    "/about": { de: false, fr: "/a-propos" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
  },
});
```

- **A page `false` is outside i18n.** Its folder is outside `src/app/[locale]`
  (`src/app/admin`, with its own root layout), and its key starts with a literal segment
  (`false_param`). The middleware lets `/admin` through untouched in every mode: no locale, no
  cookie, no rewrite, no redirect. `/de/admin` is a 404. A link to it is `/admin` from every
  locale, `getAlternates()` gives `{}`, and a `<Link locale>` switch to it is inert (the page is
  in no locale). Deeper paths inherit nothing: `"/admin": false` does not cover `/admin/users`.
  For a whole section write `"/admin/[[...path]]": false`, which covers `/admin` too
  (`[...path]` needs at least one segment). `/admin/%ZZ` and `/Admin` are not that page and go
  through i18n.
- **A locale `false` has no URL of the page.** `/de/about` is a 404. On a URL without a prefix,
  a cookie or `Accept-Language` that chose `de` is skipped once: the same sources are read again
  in the same order, the next locale with a URL of the page wins, the default if nothing else
  does, and nothing is written to the cookie. No such locale is a 404, and so is a locale from
  the prefix or from your own `detectLocale`. `getPathname()` returns `""`, `getAlternates()`
  leaves `de` out (`{}` in `de` itself), `<Link locale="de">` renders an inert `<a>` without
  `href` (`aria-disabled`), and `push`/`replace`/`prefetch` do nothing, without a warning: it
  is your configuration. A page `false` in every locale is an error (`all_false`): write `false`
  for the page instead. Under `localePrefix: "never"` a locale cannot be `false`
  (`unprefixed_false`): one URL serves every locale.
- The 404 is Next.js's own not-found route (`/_not-found`): your `app/global-not-found.tsx` (with
  `experimental: { globalNotFound: true }`, see the root not-found under Limits) or, without
  Cache Components, an `app/not-found.tsx` with its root layout; otherwise Next.js's default,
  with status 404 for a page load, an RSC request and a prefetch, also beside a root catch-all.

### Template hrefs and typed hrefs

An object href whose `pathname` is a key with brackets names that page; `params` fill it, with
decoded values (a list for a catch-all), each encoded once per segment. `<Link>`,
`useLocalizedRouter()`, `getPathname()` and `getAlternates()` take it; `query` and `hash` stay:

```tsx title="src/app/[locale]/PostLink.tsx" check=group=next-c1
import { Link } from "@comvi/next/navigation";

export function PostLink({ slug }: { slug: string }) {
  return <Link href={{ pathname: "/blog/[slug]", params: { slug } }}>{slug}</Link>;
}
```

Only a `pathname` that is a key of `pathnames` with brackets is a template. Any other pathname,
brackets included (`{ pathname: usePathname() }` on `/files/[x]`), and every string href stay a
concrete path: brackets in them are characters, and a development build warns once for a
bracketed pathname that is not a key. An object's `pathname` is path text (a `?` or `#` in it
is encoded); `query` or `search` and `hash` combine the same way in all four APIs, and one
trailing slash is kept where `trailingSlash` is unset. In development a missing, empty, `.`/`..` or wrongly shaped value throws
`param_missing`, `param_value` or `param_kind`; a production build does not check values, and
gives `""` (no URL) for a missing one.

An object href with a `protocol`, `host` or `hostname` is external and is not localized: `http` or
`https` gives a link to that URL; any other protocol (`mailto`, `javascript`, `data`) is no URL,
so `<Link>` renders the inert link and `redirect` throws `no_url`. Write a `mailto:` link as a
string href.

To type hrefs by your routing,
register it once; `pathname` then offers the keys and `params` follows the key (any other string
is still accepted):

```ts title="src/i18n/register.ts" check=group=next-c1
import { routing } from "./routing";

declare module "@comvi/next" {
  interface Register {
    routing: typeof routing;
  }
}
```

### Translated slugs: `<LocaleParams>` and `useSwitchLocalePath()`

A page whose parameter differs per locale (`/blog/hello` is `/de/artikel/hallo`) gives its values
to `<LocaleParams value>`; `useSwitchLocalePath()` gives a locale switcher the current page's URL
in each locale with them, and `getAlternates()` takes the same map as `params`. Put
`<LocaleParams>` around the switcher: the server HTML then has the translated URLs.
List every locale, the default included: a locale left out keeps the current page's value, so
the English link of the German page would carry the German slug. The page must be a key of
`pathnames` (`"/post/[slug]": {}` is enough when its URL is the same in every locale): the
middleware and the links read URLs as text, so only a listed page has parameters Comvi knows. On a
page that is not listed `<LocaleParams>` throws `param_unknown` in development:

```tsx title="src/app/[locale]/blog/[slug]/page.tsx" check=group=next-c1
import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { LocaleParams } from "@comvi/next/navigation/extras";
import { routing } from "@/i18n/routing";
import { LocaleSwitcher } from "../../LocaleSwitcher";

// Every locale, the default included: a locale left out keeps the current page's value.
const slugs = { en: { slug: "hello" }, de: { slug: "hallo" }, fr: { slug: "bonjour" } };
type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  return { alternates: getAlternates(routing, { locale, href: `/blog/${slug}`, params: slugs }) };
}

export default function Page() {
  return (
    <LocaleParams value={slugs}>
      <LocaleSwitcher />
    </LocaleParams>
  );
}
```

```tsx title="src/app/[locale]/LocaleSwitcher.tsx" check=group=next-c1
"use client";
import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

export function LocaleSwitcher() {
  const switchLocalePath = useSwitchLocalePath();
  return ["en", "de", "fr"].map((locale) => (
    <Link key={locale} href={switchLocalePath(locale)} locale={locale}>
      {locale}
    </Link>
  ));
}
```

#### A switcher in the header

A layout does not know the page's parameters: Next.js renders it without them and keeps it on
screen when the page changes. A switcher in a layout's header is therefore a
[parallel route](https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes), a
slot that has a file for the page and gets its `params`:

```text
src/app/[locale]/
  layout.tsx                      the header, with {switcher} in it
  @switcher/default.tsx           the switcher without values (Next.js requires the file)
  @switcher/page.tsx              the switcher of the home page
  @switcher/[...page]/page.tsx    the switcher of every other page
  @switcher/blog/[slug]/page.tsx  the switcher of a post, inside <LocaleParams>
  blog/[slug]/page.tsx            the post
```

```tsx title="src/app/[locale]/layout.tsx" check=skip:needs-readme-server-file
import type { ReactNode } from "react";
import { I18nProvider } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";

type Props = { children: ReactNode; switcher: ReactNode; params: Promise<{ locale: string }> };

export default async function LocaleLayout({ children, switcher, params }: Props) {
  const { locale } = await params;
  const { i18n, dir } = await getI18n({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <I18nProvider i18n={i18n} routing={routing}>
          <header>{switcher}</header>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
```

```tsx title="src/app/[locale]/@switcher/default.tsx" check=group=next-c1
import { LocaleSwitcher } from "../LocaleSwitcher";

export default function Default() {
  return <LocaleSwitcher />;
}
```

```tsx title="src/app/[locale]/@switcher/page.tsx" check=group=next-c1
export { default } from "./default";
```

```tsx title="src/app/[locale]/@switcher/[...page]/page.tsx" check=group=next-c1
export { default } from "../default";
```

```tsx title="src/app/[locale]/@switcher/blog/[slug]/page.tsx" check=group=next-c1
import { LocaleParams } from "@comvi/next/navigation/extras";
import { getPost } from "@/lib/posts";
import { LocaleSwitcher } from "../../../LocaleSwitcher";

export default async function PostSwitcher({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getPost((await params).slug);
  return (
    <LocaleParams value={post?.slugs}>
      <LocaleSwitcher />
    </LocaleParams>
  );
}
```

```ts title="src/lib/posts.ts" check=group=next-c1
import { cache } from "react";

type Post = { title: string; slugs: Record<string, { slug: string }> };

// `cache()`: the page, its metadata and the slot ask the CMS once per request. `slug` is the
// route's param, which Next.js gives percent-encoded, as a URL needs it.
export const getPost = cache(async (slug: string): Promise<Post | undefined> => {
  const response = await fetch(`https://cms.example.com/posts/${slug}`);
  return response.ok ? response.json() : undefined;
});
```

- A `value` of `null` or `undefined` keeps the slug on screen in every locale.
- Every page needs a file in the slot: its own, or `[...page]`, which answers for the pages without
  one. `default.tsx` does not: when a client navigation opens a page the slot has no file for,
  Next.js leaves the slot's last content on screen. `<LocaleParams>` drops its values there, but
  after Back it can mount on that page, and then the link has the post's slug (`param_unknown` in
  development). Next.js 16 does not build a `[...page]` that no page needs: leave it out where
  every page has its own slot file.
- If `app/[locale]` has a catch-all page, give the slot's file the same folder name:
  `@switcher/[...slug]/page.tsx` beside `[...slug]/page.tsx`. Next.js does not serve two catch-alls
  with different names; Next.js 15 reports it only when the app starts. Beside an optional one,
  `[[...slug]]`, use `@switcher/[[...slug]]/page.tsx`, leave out `@switcher/page.tsx`, and give each
  other page its own slot file: on Next.js 15 an optional catch-all does not answer for them.
- On Next.js 15 the `[...page]` file makes every URL under a locale match, so the 404 of an unknown
  URL is `app/[locale]/not-found.tsx`, and it needs JavaScript to appear (the status is 404 either
  way). On Next.js 16 it stays the root one, in the HTML.
- A static page stays static with the slot: a post listed in `generateStaticParams` is prerendered
  with its translated links.
- Under Cache Components wrap the slot in the layout: `<Suspense>{switcher}</Suspense>`, and
  read the post in a `"use cache"` function. A prerendered page then has the links in its HTML. A
  slot that waits for uncached data is streamed after the page's shell, and React shows it with
  a script: a visitor without JavaScript does not see that switcher.
- If the header belongs to the posts only, `blog/[slug]/layout.tsx` gets the `params` too: put
  `<LocaleParams>` around the header there, without a slot. The pages below it, such as
  `blog/[slug]/comments`, keep the values.
- A `<LocaleParams>` with `children` that stays mounted while its page changes, such as a client
  header that loads the values itself, needs `key={pathname}` (`usePathname()`): its values are for
  the page it was mounted on.

After hydration the values also reach a switcher outside `<LocaleParams>`. That is all it
does without `children`: `<LocaleParams value={slugs} />` in the page renders nothing, and a
switcher in the layout has the untranslated slug until hydration.

`switchLocalePath(locale)` is the prefixed URL for another locale (the middleware records it and
redirects to the public one) and the public URL for the current one; `""` where the page has no
URL in that locale (or for a locale outside `locales`), which `<Link>` renders as the inert link. `""` means "no URL" everywhere:
`<Link href="">` and `{ pathname: "" }` are the inert link with or without `locale`, `push`,
`replace` and `prefetch` do nothing, `getPathname({ href: "" })` is `""` and `createRedirect`'s
`redirect` throws `no_url`, so a switch path passed on never becomes the home page. Write the root
as `"/"`. The current query is kept as it is, a `localeDetection.queryParam` included
(`?lang=en` stays on the `de` URL: the middleware's option does not reach the browser); the
prefix wins over the query, so the page is in the right locale. `<Link locale>` hands a URL
that already has a locale's prefix to Next.js as written, so the switch URL goes as it is and the
click records the locale. For the same reason a switcher built as
`<Link href={usePathname()} locale>` hands a page whose path starts with a locale code
(`/[section]/help` with `section` `de`: `usePathname()` is `/de/help`) over as written;
`useSwitchLocalePath()` reads the page itself (and gives `""` where the middleware would read its
first segment as a prefix). Without `children`, the values belong to
the page that gave them: they are dropped when it goes, or when the URL changes while it stays
mounted with the same `value` (in a layout). A switcher uses the nearest `<LocaleParams>` around it
that has values. Outside, the innermost one with values wins whole and, of several beside each
other, the last mounted (without `children`, the last given a new `value`). Values that cannot
make a URL are reported where they are given: in development `<LocaleParams>` and
`getAlternates()` throw (`param_unknown` for a name the page's key does not have, mapped page or
not; `param_missing` for an empty string; `param_value` for `.` or `..`; `param_kind` for a list
where one value goes, or the reverse); in production nothing throws: `getAlternates()` leaves
that locale out, and `switchLocalePath()` does not check the values (it writes the URL they make,
`""` for an empty one). A post without a slug in a
locale (a CMS entry not translated yet): omit that locale's entry, or leave the value
`undefined` to keep the current one; an empty string is an error in development and no URL in
production.

Limits:

- A page has a URL in a locale only when that URL, read in that locale, is the same page with the
  same values. With `/blog/[slug]` → de `/artikel/[slug]` beside `/news` → de `/artikel/neu`, the
  blog post `neu` has no German URL (`/artikel/neu` is `/news`): `getAlternates()` leaves `de`
  out, `getPathname()` returns `""`, a `<Link locale="de">` to it renders an inert `<a>` without
  `href` (`aria-disabled`), `push`/`replace`/`prefetch` do nothing, and a development build warns.
  A request for `/de/blog/neu` goes to `/de/artikel/neu`, the `/news` page.
- With `localePrefix: "never"`, a page folder at another locale's translated path
  (`artikel/help` beside `/blog/[slug]` → de `/artikel/[slug]`) and a root catch-all beside
  translated pages have no accepted map: one unprefixed URL would be two pages. Use a
  prefixed mode or rename the folder.
- A key that is displaced in a locale and is also another page's URL there (`/blog/old` → de
  `/alt`, beside `/archive/[id]` → de `/blog/[id]`): a prerendered page of `/blog/old` gets the
  other page's path from `usePathname()` on the server, and the browser corrects it after a
  hydration warning. A development build warns; give one of the pages another path.
- Under `"never"` a response removes one leading locale code: `/en/en/q` is two redirects,
  `/en/q` and then `/q`.
- With `localeCookie: false` an unprefixed URL cannot carry a choice of language:
  `/en/about` redirects to `/about`, where detection runs again. A client-router fetch (a
  prefetch, a navigation's RSC request) records no cookie either, so under `redirectOn: "all"`
  a fetch of `/en/about` with a `de` cookie is two redirects, `/about` and `/de/über-uns`.
- Next.js's own `trailingSlash` redirect is a separate hop before the middleware's.
- A switcher outside `<LocaleParams>` gets the values after hydration: in the server HTML it has
  the untranslated value (`/de/artikel/hello`), so a crawler or a visitor without JavaScript
  following it reaches the German page under the English slug. A switcher inside has the
  translated one. `getAlternates()` with `params` is right in the server HTML. `useSwitchLocalePath()` keeps the
  current URL's query and hash, read from the browser after
  hydration: the server HTML has neither. A change of the query alone, on the same path, shows
  at once where the browser has the Navigation API. Elsewhere it shows at the switcher's next
  render.
- A page that has no URL in the visitor's language (it is `false` there) does not change their
  language: the reselection and the page it lands on keep the cookie, so the next page they open
  is in their language again. A navigation from another locale of the same page is a language
  switch and records it (`<Link locale>`, the router, and a plain link alike); a switch link
  opened without JavaScript (a new tab, a crawler) is a page load and keeps the cookie.
- The 404 of a URL no page matches (`/uk/nope`, `/nope`, `/xx`) is your ROOT not-found, not
  `app/[locale]/not-found.tsx`, which Next.js renders only for `notFound()` inside `[locale]`
  (with a catch-all page under `[locale]` every URL of a locale matches, and its `notFound()`
  renders `app/[locale]/not-found.tsx`). The root one renders outside `[locale]/layout.tsx`,
  so it brings its own `<html>`: `app/global-not-found.tsx`, with
  `experimental: { globalNotFound: true }` in `next.config.ts`. `next build` with Turbopack uses
  the file even without the flag, but webpack (and Next.js 15.5, where webpack is the default)
  ignores it without it: set the flag. Its `getI18n()` reads the middleware's locale, request
  data, so the page is rendered per request: `instant = false`, a Next.js 16 option needed under
  Cache Components (without it `next build` fails). Under Cache Components an
  `app/not-found.tsx` of this shape fails `next build`, and so does one that reads `headers()`:
  `Route "/_not-found": Next.js encountered uncached or runtime data during prerendering`.
  Under Cache Components the first request of a never-rendered URL that calls `notFound()` can
  answer 200, later requests answer 404; in both the server HTML is Next.js's empty error page
  and the not-found is drawn in the browser.

  ```tsx title="src/app/global-not-found.tsx" check=group=next-1
  import { getI18n } from "@/i18n/server";

  export const instant = false;

  export default async function NotFound() {
    const { t, locale, dir } = await getI18n();
    return (
      <html lang={locale} dir={dir}>
        <body>
          <h1>{t("notFound")}</h1>
        </body>
      </html>
    );
  }
  ```

- Next.js hands a page its params percent-encoded (`%C3%BC`, `a%2Fb`) and strips a leading
  `_NEXTSEP_` from a captured segment; decode them in the page.

An `href` of another locale's pattern is not read as its page (`/fr/artikel/x` is not the French blog page and does not redirect to `/fr/article/x`: it is a 404 unless a page owns it), and a page's own records, a listed catch-all included, answer before another
locale's templates. `@comvi/next` routes the App Router: do not set Next.js's own `i18n` option
(the Pages Router's locale routing), which takes the prefix first; `withComvi()` throws on it.

## Trailing slash

Unset, a URL keeps the slash its href was written with. `trailingSlash: true` ends every URL Comvi
generates with one `/`: `<Link>`, the router, `getPathname()`, `getAlternates()` and the `Location`
of every middleware redirect. Set the same value in next.config: Next.js redirects (308) every URL
that disagrees with its own `trailingSlash` before the middleware runs, so a difference would cost
every link one more hop. `defineRouting` throws `slash_mismatch` in development and in `next build`
when the two differ:

```ts title="src/i18n/routing.ts" check=group=next-d2
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  trailingSlash: true, // next.config: { trailingSlash: true }
});
```

```ts title="next.config.ts" check=group=next-d2
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({ trailingSlash: true });
```

- One slash at most: `true` adds one, `false` removes one; a path written with two keeps the other.
- The root of a prefixed locale is `/de/`; the unprefixed root stays `/`.
- No slash follows a last segment with a dot (`/files/report.pdf`), as Next.js does; `%2E` is not a
  dot. The rule reads the page's own last segment, never the locale prefix: a locale's root is
  `/de/`.
- Unlike Next.js, `/.well-known/…` paths get the slash too: keep them out of the middleware matcher
  and write their links without Comvi.
- The middleware never redirects for a slash alone: `/de/about` and `/de/about/` are the same page.
  Next.js's own redirect makes the URL canonical.
- `usePathname()` keeps the slash the browser's URL has: compare paths with one trailing slash
  removed.
- `trailingSlash: false` writes none, the prefixed root included (`/de`).
- Leaving it unset with next.config's `trailingSlash: true` is `slash_mismatch` too: Next.js would
  add the slash to `<Link>` but redirect every `Location`, canonical and `getPathname()` URL once.
  Set `trailingSlash: true` in `defineRouting`. With `skipTrailingSlashRedirect` in next.config,
  Next.js redirects nothing and the two are not compared.

## Redirect status

The middleware redirects with 307 by default. `redirectStatusCode` (301, 302, 303, 307 or 308)
changes it for one kind of redirect only: where the locale comes from the URL path, the locale's
prefix kept in the target or the default locale an unprefixed path names. Every other redirect
stays 307, because a browser caches a permanent redirect and would replay it after the visitor
picks another language:

```ts title="src/proxy.ts" check=group=next-d2
import { createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware({ ...routing, redirectStatusCode: 308 });
```

| Redirect                                                                                            | Status               |
| --------------------------------------------------------------------------------------------------- | -------------------- |
| a slug to this locale's slug, the locale from the prefix (`/de/about` → `/de/ueber-uns`)            | `redirectStatusCode` |
| an unprefixed path to its default-locale URL (`/a-propos` → `/about` under `as-needed`)             | `redirectStatusCode` |
| a slug to a page outside i18n, the locale from the path (as above)                                  | `redirectStatusCode` |
| the locale from the cookie, `Accept-Language`, the query or `detectLocale` (`/about` → `/de/about`) | 307                  |
| a prefix the public URL drops (`/en/about` → `/about`, a named switch; any prefix under `never`)    | 307                  |
| a page switched off in the cookie's locale, to another locale that has it (`false`)                 | 307                  |

A redirect of the first three kinds writes no locale cookie: the page it leads to, which keeps the
locale's prefix, records the locale. So a client without the cookie (a crawler, `curl`, a first
visit) gets the configured status too, and a cached permanent redirect skips no write. The named
switch is 307 and writes the cookie, so `<Link locale>` keeps working after a permanent redirect
was cached. A redirect whose target can depend on the visitor (any redirect once `detectLocale`
is set, a locale from the cookie or a header) is 307 with `Cache-Control: private, no-store`, so
no cache replays one visitor's answer to another. Next.js's own
trailing-slash redirect is 308 and is not the middleware's.

## Redirects on the server: `createRedirect`

`createRedirect(routing)` gives `redirect`, Next.js's `redirect` to a localized URL: the URL
`<Link>` and `getPathname()` give for the same href. It works in Server Components, Server Actions
and Route Handlers, and it is exported by the server build only (a Client Component navigates with
`useLocalizedRouter()`):

```ts title="src/i18n/navigation.ts" check=group=next-d2
import { createRedirect } from "@comvi/next";
import { routing } from "./routing";

export const { redirect } = createRedirect(routing);
```

```tsx title="src/app/[locale]/old/page.tsx" check=group=next-d2
import { redirect } from "@/i18n/navigation";

type Props = { params: Promise<{ locale: "en" | "de" }> };
export default async function Page({ params }: Props) {
  const { locale } = await params;
  redirect({ href: "/about", locale }); // "/de/about" for de, "/about" for en
}
```

- `locale` is required: a Server Component has no current locale to fall back to.
- `href` is what `<Link>` takes: a path, Next.js's URL object, or a template with `params`.
- `forcePrefix: true` builds the named switch's URL (`/en/about` for the default locale too): when
  the browser loads it as a page, the middleware records the locale in the cookie and redirects to
  the public URL. Next.js follows a Server Action's redirect with a client-router fetch, which the
  middleware does not record: in a Server Action that changes the language, set the cookie
  yourself first (`(await cookies()).set(name, locale, …)` with your `localeCookie` settings).
  `getPathname({ href, locale, forcePrefix: true })` returns the same URL without redirecting
  (a language switcher rendered on the server, a link in an email). `forcePrefix: false` is the
  same as leaving it out; a page outside i18n (`false` in `pathnames`) has no such URL (`""`).
- The second argument is Next.js's `"push"` or `"replace"`. The status is Next.js's: 307, or 303
  in a Server Action. The redirect writes no cookie itself.
- Next.js adds `basePath` in a Server Component and a Server Action; Comvi does not. In a Route
  Handler Next.js adds none, to its own `redirect()` either: return
  `NextResponse.redirect(new URL(basePath + path, request.url))` with
  `path = getPathname({ href, locale })`, after checking it: `""` means the page has no URL in
  that locale, and with `domains` it may be an absolute URL already (then redirect to it as it is).
- TypeScript ends the code path at a call of a function declared `never` only when its type is
  written out; `redirect` comes from a destructuring, so write `return redirect(...)` where the
  code after it must be unreachable.
- An href with no URL in that locale (a page `false` there, or `""`, a path function's "no URL")
  throws `no_url` naming the locale (the href is not printed: it may carry an address or a
  token), and an unknown locale throws `unknown_locale`: a redirect to nowhere is a bug.
- There is no `permanentRedirect` twin: for a permanent one, call Next.js's `permanentRedirect`
  with `getPathname()`.

## Both URLs for the default locale: `prefix-and-default`

`localePrefix: "prefix-and-default"` works as `"as-needed"`, and the default locale ALSO answers
with its prefix: `/en/about` and `/about` are both pages (200), and `/en/about` records `en` in the
cookie. Every URL Comvi writes for the default locale stays unprefixed (links, `getPathname()`,
canonical, hreflang, `x-default`, the `Link` header), so moving from `"as-needed"` shifts no
canonical. The named switch to the default (`<Link locale="en">`) keeps its prefix and is now
answered without a redirect.

```ts title="src/i18n/routing.ts" check=group=next-d1p
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "prefix-and-default",
});
```

- `/en/about` carries no canonical of its own: set it with `getAlternates()` (it names `/about`).
- A page whose first parameter is a locale code (`/[section]/…` with section `de`) is served at
  `/en/de/…` but has no link or canonical: its unprefixed URL would be German.
- `LocalePrefixMode` has four values: an exhaustive `switch` over it needs this case.

## Custom prefixes: `localePrefixes`

`localePrefixes` gives a locale another URL prefix than its code, one segment:

```ts title="src/i18n/routing.ts" check=group=next-d1c
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "en-GB", "de"],
  defaultLocale: "en",
  localePrefixes: { "en-GB": "/uk" },
});
```

Every URL of `en-GB` is `/uk/…`: links, the router, `getPathname()`, alternates and every
`Location`. The rest keeps the code: the `[locale]` folder's param, `useLocale()`, the cookie,
hreflang (`hreflang="en-GB"`) and `getI18n({ locale })`. `usePathname()` returns the path without
the prefix. `/en-GB/about` is no locale: the request goes as written (usually a 404). A prefix may
hold an inner dot (`/v1.2`) and must not be another locale's code or prefix, in any case
(`prefix_taken`). The documented matcher skips a path with a dot, so a dotted prefix needs its own
entry (`"/v1.2/:path*"`); its home is `/v1.2` without a slash under `trailingSlash: true`, as for
any last segment with a dot (Next.js itself redirects `/v1.2/` to `/v1.2`). Under `localePrefix: "never"` the map is checked and does nothing.

Limit: under `as-needed`, a default locale with a custom prefix and a page whose own path starts
with that locale's code (`/en/…` for `en` with `{ en: "/english" }`) is a corner `usePathname()`
gets wrong: it reads that first segment as the locale. Give such a page another path, or the
default locale no custom prefix.

## Domains

One host per group of locales: the data in the routing, the behaviour the `domains` function you
add to its `use` (an app without it ships none of this code). Static rendering: when every locale
is listed by exactly one domain, a page's domain follows from its locale and pages stay static;
when a locale is listed by two domains, the links depend on the request's host, so no page under
`<I18nProvider routing>` is static (it renders per request).

```ts title="src/i18n/routing.ts" check=group=next-d1
import { defineRouting, domains } from "@comvi/next";

export const routing = defineRouting({
  locales: ["en", "fr", "de"],
  defaultLocale: "en",
  domains: [
    { domain: "example.com", defaultLocale: "en", locales: ["en", "fr"] },
    { domain: "example.de", defaultLocale: "de", locales: ["de"] },
  ],
  use: [domains()],
});
```

```ts title="src/proxy.ts" check=group=next-d1
import { alternateLinks, createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware({
  ...routing,
  use: [...routing.use, alternateLinks()],
});
```

Keep `...routing.use`: a middleware whose `use` lacks `domains` while the routing has
`domains` data throws when it is created, in every build.

- **The host.** `Host`, compared exactly with its port and without case. `X-Forwarded-Host` (its
  first value) only with `trustForwardedHost: true` in `createMiddleware`, behind a proxy that
  sets it; otherwise a client would choose its domain. A host that is no configured domain is
  served as without domains.
- **Each locale has a home:** the domain where it is the default, else the first that lists it.
  Every locale is served by a domain (`domain_missing`); the top `defaultLocale` serves an unknown
  host.
- **Detection** (`/`, the cookie, `Accept-Language`, `redirectOn: "all"`) chooses among the
  domain's locales; an unprefixed path is the domain's default. A `detectLocale` answer the host
  does not serve is the host's default, never a redirect.
- **Another domain's locale** (`/de/about` on example.com) is one 307 to its home, always with the
  prefix (`https://example.de/de/about`), the page's localized path in the same response, no
  cookie, whatever `redirectStatusCode` says. The destination reads the locale from the prefix,
  records it and, where it is its default, drops the prefix: a page is reached in at most two
  redirects.
- **Links** stay on this domain when it serves the locale (relative, prefixed by this domain's
  default) and go to the home otherwise, absolute, a named switch with its prefix. Such a link is a
  plain `<a>`: Next.js neither prefetches nor routes it, and nothing writes the cookie (the
  destination's middleware does); `push` and `replace` to it are full navigations
  (`location.assign`). The server `<I18nProvider>` tells the browser the request's domain, as data,
  so the server HTML and the hydrated page have the same hrefs. A plain `next/link` to another
  domain's locale (`/de/…` on example.com) is prefetched across origins and Next.js logs "Failed to
  fetch RSC payload" before a full navigation: link locales with Comvi's `<Link>`.
- **Canonical, hreflang and `x-default`** (`getAlternates()`, the `Link` header) are always on the
  locale's home, absolute; `x-default` is the top default's home. Under `"never"` hreflang stays:
  a URL shared by two locales of one domain names only that domain's default, and so does a URL a
  translated parameter value gives another locale of that domain (it is served in the default).
- **Server helpers** `getPathname()` and `redirect()` take the request's host as `domain`: a
  locale that domain serves gets a relative URL, another the locale's home, absolute. Without
  `domain`, or with a host that is no configured domain (a development build warns), every URL is
  the locale's home, absolute: always the right language, one hop longer than needed at most.
  Under `"never"` a link or helper URL to another domain carries the locale's prefix
  (`https://example.com/fr/blog`): that domain has no cookie for it yet, so the URL names the
  locale, and the destination records it and drops the prefix. Its SEO URLs stay unprefixed.
  Pass the host the middleware reads (`X-Forwarded-Host` only if you set `trustForwardedHost`):

  ```ts title="src/i18n/pathname.ts" check=group=next-d1
  import { headers } from "next/headers";
  import { createGetPathname } from "@comvi/next";
  import { routing } from "./routing";

  const getPathname = createGetPathname(routing);

  export async function germanAbout() {
    const h = await headers();
    // with trustForwardedHost: h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host")
    const domain = h.get("host") ?? undefined;
    return getPathname({ locale: "de", href: "/about", domain });
  }
  ```

  Absolute URLs are `https:`, and `http:` from a development server, the middleware's and the
  links' too (a development server with `--experimental-https` gets `http:` URLs to another domain).

- `false` is `domain_default_false` for a locale that is the top `defaultLocale` or a domain's
  default when those defaults are two or more different locales (they then share the unprefixed
  URLs); with one default for every domain (`{ en: false }` on a single-language setup) it is
  accepted as without domains, and for any other locale it works.
- **A domain's own `localePrefix`** replaces the routing's mode on that domain; unset, the
  routing's applies. The domain's mode decides the middleware's redirects, rewrites and cookie on
  its host, and every URL whose destination is that domain: links, the router, the switcher,
  `getPathname()`, `redirect()`, canonical and hreflang. A URL to a `"never"` domain carries the
  locale's prefix (`https://example.de/de/about`), as under a global `"never"`; the destination
  records the locale and drops the prefix. Custom prefixes (`localePrefixes`) stay the routing's.
  The browser learns each domain's mode from the server `<I18nProvider>`'s data:

  ```ts check=group=next-domain-mode
  import { defineRouting, domains } from "@comvi/next";

  export const routing = defineRouting({
    locales: ["en", "fr", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    domains: [
      { domain: "example.com", defaultLocale: "en", locales: ["en", "fr"], localePrefix: "always" },
      { domain: "example.de", defaultLocale: "de", locales: ["de"], localePrefix: "never" },
    ],
    use: [domains()],
  });
  ```

Limits:

- When a locale is listed by two domains, the links depend on the host, so the server
  `<I18nProvider>` reads the request and pages under it render per request (with every locale on
  one domain it reads nothing and pages stay static). There, a page Next.js renders without the
  middleware (`force-static`) has the links of an unknown host. `output: "export"` with domains is a
  build error (`domain_static`): static files have no middleware to read the host.
- With `cacheComponents` (Next.js 16), a locale listed by two domains makes the provider read the
  request outside a `<Suspense>`: the build reports a blocking route. Wrap `<I18nProvider>` in
  `<Suspense>` there, or list each locale on one domain (then nothing is read and the pages
  prerender).
- The routing object holds `use`, a list of functions: a Client Component cannot receive it as a
  prop. `<I18nProvider routing>` hands the browser the routing without it; pass a Client
  Component only the fields it reads.
- The server `<I18nProvider>` learns the request's domain from the middleware, as the name of a
  configured domain (never a URL). A page the middleware's matcher skips (a path with a dot,
  under the documented matcher) gets the links of an unknown host; a client can at most name
  another configured domain there, which changes only which of the correct URLs are relative.
- A `localeCookie.domain` shared by domains that serve different locales (`.example.com` for
  `fr.example.com` and `de.example.com`) lets a visit to one overwrite the preference the other
  recorded.
- A shared cache (a CDN) in front of the app must key pages on the host, and on
  `X-Forwarded-Host` if you set `trustForwardedHost`: the same path renders other links on
  another domain.

## The `Link` header: `alternateLinks`

`alternateLinks` from `@comvi/next/proxy` (and `/middleware`) adds the `Link` header (Google's
"localized versions" form) to every page the middleware serves: the URL of the page in each
locale, absolute, and `x-default`; a locale where the page is `false` is left out. Without domains
it needs your origin, because the header is never built from `Host` or `X-Forwarded-Host` (behind
a shared cache a client could set the hreflang others get):

```ts title="src/proxy.ts" check=group=next-d1p
import { alternateLinks, createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware({
  ...routing,
  use: [...routing.use, alternateLinks({ origin: "https://example.com" })],
});
```

With `domains`, write `alternateLinks()`: each URL is on its configured domain, and an `origin`
is an error (`link_origin`). It belongs to the middleware: in the routing's `use` it is
`use_place` (the browser would ship it).

- No header on a redirect, on the routing's own 404 (a page `false` in the locale), on a page
  outside i18n, or under `"never"` without domains (one URL serves every locale there).
- The middleware does not know the page's final status: a page that answers 404 or redirects
  itself keeps the header. For the header on 200 pages only, set the
  alternates in the page's metadata with `getAlternates()` instead.
- The middleware knows no translated slug values: a page with `<LocaleParams>` lists the
  untranslated ones; set its alternates with `getAlternates({ params })`.
- The header is sent only while it fits in 4,096 bytes (nginx's default proxy buffer is 4 KB):
  a long path, or many locales, gets no header; the page's own
  `getAlternates()` metadata still lists the alternates. A path the routing does not map is a
  page the middleware cannot tell from a 404, so it gets the header too, within that bound.
- Without `domains`, `alternateLinks()` with no `origin`, or one that is not an origin, throws
  `link_origin` when the middleware is created, in production too (a development build says why).

## Routing configuration errors

`defineRouting` checks the routing in development and during `next build`, on the server,
so a bad option or map fails the build; it never checks at production runtime, and the browser
checks in development only. A development build names the option and says what is wrong
(``[@comvi/next] `pathname` is not an option.``); the build gives the code instead
(``[@comvi/next] `pathname` (unknown_key).``). Options only the middleware sees
(`localeDetection`, `detectLocale`, `trustForwardedHost`, the middleware's `use`) are checked in
development only, with two exceptions that throw in every build when the middleware is created:
`domains` data without `domains()` in `use` (`use_missing`), and, without `domains`,
`alternateLinks()` with no `origin` or one that is not an origin (`link_origin`). A config passed to
`createMiddleware` without `defineRouting` is checked in development only: in production an
invalid map is not reported and may throw when the middleware is created, throw on a request, or
route to the wrong page. An app built with `output: "export"` has no middleware; its
`defineRouting` is checked during `next build` like any other. The codes:

| Code                    | The option, `pathnames` entry or href `pathname` …                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unknown_key`           | is not an option                                                                                                                                                  |
| `invalid_value`         | must be one of                                                                                                                                                    |
| `invalid_type`          | must be                                                                                                                                                           |
| `locale_chars`          | must be letters and digits, joined by single "-" or "\_"                                                                                                          |
| `locale_case`           | differs from another locale only in case                                                                                                                          |
| `default_locale`        | must be one of `locales`                                                                                                                                          |
| `later`                 | is not supported                                                                                                                                                  |
| `not_absolute`          | must start with "/"                                                                                                                                               |
| `trailing_slash`        | must not end with "/"                                                                                                                                             |
| `root`                  | cannot be "/": the root path is not translated                                                                                                                    |
| `query_or_hash`         | must not contain "?" or "#"                                                                                                                                       |
| `encoded`               | must be readable text, not percent-encoded: it contains "%"                                                                                                       |
| `empty_segment`         | must not contain "//"                                                                                                                                             |
| `reserved_char`         | must not contain "(", ")", ":", "\*" or a backslash                                                                                                               |
| `unsafe_char`           | must not contain whitespace, a control character, U+FFFD or a lone surrogate: a URL does not carry it unchanged                                                   |
| `key_chars`             | may use only A–Z, a–z, 0–9 and ".", "\_", "~", "-" in a literal segment                                                                                           |
| `page_not_object`       | must be an object of locales                                                                                                                                      |
| `locale_value`          | must be a non-empty string                                                                                                                                        |
| `unknown_locale`        | names a locale that is not in `locales`                                                                                                                           |
| `locale_segment`        | must not start with a locale code                                                                                                                                 |
| `duplicate`             | is the same path as another page in this locale                                                                                                                   |
| `value_is_key`          | is the key of another page                                                                                                                                        |
| `segment`               | has a segment outside the grammar                                                                                                                                 |
| `optional_not_last`     | may have one variable-length segment, and only as the last one                                                                                                    |
| `dot_segment`           | must not have a "." or ".." segment                                                                                                                               |
| `shape`                 | must keep the shape of its key                                                                                                                                    |
| `overlap`               | matches the same URLs as another page with the same rank                                                                                                          |
| `optional_shadow`       | is always outranked by another page that adds an optional last segment                                                                                            |
| `unprefixed_overlap`    | matches the same unprefixed URLs as another page in another locale that shares the route table                                                                    |
| `unprefixed_shadow`     | outranks another page in this locale for parameter values where their keys do not, so one unprefixed URL would be two pages                                       |
| `unprefixed_false`      | cannot be `false` where locales share one unprefixed route table (`localePrefix: "never"`): one URL serves every locale there                                     |
| `all_false`             | is `false` in every locale                                                                                                                                        |
| `false_param`           | is `false` and starts with a parameter: a page outside i18n starts with a literal segment, so that neither a locale prefix nor a localized page can take its URLs |
| `false_overlap`         | is `false`: its one unprefixed URL is read in every locale, and another page's record meets it at the same rank or outranks it in some locales only               |
| `href_template`         | is not a key of `pathnames`: a `pathname` with brackets names a page by its key                                                                                   |
| `param_missing`         | has no value for the required parameter                                                                                                                           |
| `param_value`           | gives a parameter an empty, "." or ".." segment, which a URL drops or resolves away                                                                               |
| `param_kind`            | gives a list to a single parameter, a string to a catch-all, or a value that is not a string                                                                      |
| `param_unknown`         | translates a parameter its key does not have                                                                                                                      |
| `slash_mismatch`        | differs from the framework's own trailing-slash setting, which redirects every URL that disagrees                                                                 |
| `prefix_value`          | must be one segment after "/": letters and digits, joined by single "-", "\_" or "."                                                                              |
| `prefix_taken`          | is the code or the prefix of another locale (compared without case)                                                                                               |
| `domain_entry`          | must be an object with `domain`, `defaultLocale` and a non-empty `locales`                                                                                        |
| `domain_host`           | must be a host name with an optional port, without a scheme or a path                                                                                             |
| `domain_duplicate`      | is the host of another domain (compared without case)                                                                                                             |
| `domain_missing`        | is in no domain: with `domains`, every locale is served by one                                                                                                    |
| `domain_default_false`  | cannot be `false`: the locale is a default without a prefix, and with `domains` those defaults share one unprefixed route table                                   |
| `domain_static`         | cannot be used with a static build, which has no server to read the request's host                                                                                |
| `use_place`             | is middleware-only: put it in `createMiddleware`'s `use`, not the routing's (the client would ship its code)                                                      |
| `link_origin`           | must be the app's origin (`https://example.com`) without `domains`, and absent with them: the `Link` header is never built from request headers                   |
| `trust_without_domains` | has no effect without `domains`                                                                                                                                   |
| `use_missing`           | is set, but `use` does not have the function that implements it: import it from the same entry and add it                                                         |
| `use_unused`            | is in `use`, but the routing has none of the data it implements: add it, or remove the plugin                                                                     |
| `no_url`                | has no URL in that locale: the page is `false` there, or its URL there is another page's, or the href is ""                                                       |

`href_template` is in the shared table and `@comvi/next` does not throw it: a bracketed `pathname`
that is not a key is a concrete path (a development warning).

One code is this package's own:

| Code               | The option or `pathnames` entry …                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `reserved_segment` | starts with a segment Next.js serves without the middleware (`api`, `_next`): the routing would never answer its URLs |

In the browser, a production build throws the code too, never the sentence. One code is the
browser's own: `router_options` (`[@comvi/next] router.push (router_options).`) means
`router.push`, `replace` or `prefetch` of `useLocalizedRouter()` got a locale string as the second
argument; pass `{ locale }`.

## Caching and security

- **What an app may read.** The request and response header `x-comvi-locale`, the locale
  cookie's default name (`comvi_locale`) and the error codes: match on `error.code`, not on the
  sentence. The request header `x-comvi-domain` (from the middleware to the server provider) and
  the inert link's `data-comvi-disabled` attribute are internal: do not read them.

- **Caching.** Every response whose locale the visitor decided (the locale cookie,
  `Accept-Language`, the query, a header or a `detectLocale` function) carries
  `Cache-Control: private, no-store`: the redirect, the routing's own 404 and the page itself.
  With the defaults that is `/` only; a URL with a locale prefix, or one whose locale the URL
  implies, keeps Next's own caching. Under `localePrefix: "never"` with detection on, every page
  is private, and with `detectLocale` every response is. Under `"always"`, `/` is a private
  redirect and every page has a prefix, so every page stays cacheable. For a `/` page a shared
  cache can store, set `localeDetection: false`.
- **Untrusted paths.** An href without an explicit origin never leaves your site in any link
  or redirect helper (`<Link>`, the router, `getPathname`, `redirect`, the switch): a path is
  normalised under the locale's prefix (`redirect({ href: "/..//evil.com", locale })` goes to
  `/de/evil.com`), and one a browser would read as another site (`//evil.com`, `\\evil.com`,
  `{ pathname: "https:\\evil.com" }`) has no URL. A string absolute URL (`https://evil.com`)
  is an explicit external href and goes as written, to the other site. Check untrusted input (a
  `?next=` parameter) before you pass it as a string: one leading `/`, and a page you expect.

## Notes

`@comvi/next` is the one package the app installs: it brings the React binding and the core at
exactly its own version. A Server Component and a Client Component import the same names from
`@comvi/next` and get the build for their side (the `react-server` export condition). Locale
routing's provider, `<Link>` and navigation hooks come from `@comvi/next/navigation`, so an app
without links pays nothing for them; its opt-in components (`<LocaleParams>`, `<MapCookieRule>`) come from
`@comvi/next/navigation/extras`, so an app that imports neither ships neither (under webpack,
importing one of them ships both).
Code that runs elsewhere
has an entry of its own: `@comvi/next/middleware` (or `/proxy`) and `@comvi/next/plugin` for
`next.config`. `@comvi/next/routing-data`, `@comvi/next/routing-core` and
`@comvi/next/routing-core/prefix` are internal: `withComvi()` points them at the app's routing,
and an app does not import them.

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Troubleshooting

- **Do not add `@comvi/react` next to `@comvi/next`.** `@comvi/next` brings its own; a second
  install of another version is a second copy of the binding, whose hooks do not see the
  provider of the first.
- **`two copies? (no_provider)` in production** (after `[@comvi/next]`, or `[@comvi/react]` when
  the hook comes from a second copy) means a hook found no provider of its own copy above it: it
  is outside `<I18nProvider>`, or it comes from one copy of `@comvi/react` and the provider from
  another. The development build names which. Install one version (`npm ls @comvi/react`) and import
  everything from `@comvi/next`.
- **`COMVI_ROUTING_PLUGIN`** means the routed `<I18nProvider>` of `@comvi/next/navigation` found
  no routing from `withComvi()`: wrap `next.config` in `withComvi()` (Setup), and name a routing
  file outside `src/i18n/routing.ts` and `i18n/routing.ts` with `withComvi({ routing })`.
- **`` `Link` is exported by @comvi/next/navigation, not by @comvi/next ``** (a development build;
  so for the navigation hooks): import it from `@comvi/next/navigation`.
- **`` `LocaleParams` is exported by @comvi/next/navigation/extras ``** (a development build; so
  for `MapCookieRule`, imported from `@comvi/next` or
  `@comvi/next/navigation`): import it from `@comvi/next/navigation/extras`.

## Limits

[Limits](https://comvi.io/docs/i18n/limitations) lists what Comvi i18n does not do. Among its
entries:

- [`{count, number}` and `{when, date}` are not message syntax](https://comvi.io/docs/i18n/limitations#no-number-date-args): format the value with `useFormat()` (in a Server Component, `formatNumber(i18n, …)` or `formatDate(i18n, …)`) and pass the result as a plain param.
- [Text that only a Server Component renders is not editable on the page with the Comvi editor](https://comvi.io/docs/i18n/limitations#editor-server-components).
- [A handed-over catalog replaces the browser's catalog of the same locale and namespace whole](https://comvi.io/docs/i18n/limitations#handover-replaces-slot), and [a payload carries every catalog the server instance holds](https://comvi.io/docs/i18n/limitations#handover-size).
- [After a switch, a namespace inside a hidden `<Activity>` loads when the subtree is shown](https://comvi.io/docs/i18n/limitations#react-activity).

Read next: the [Next.js guide](https://comvi.io/docs/i18n/next) and
[`@comvi/react`](https://www.npmjs.com/package/@comvi/react) for what `useI18n()` and `<T>` do.

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
