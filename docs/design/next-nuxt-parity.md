# Next and Nuxt: one behaviour contract, two adapters

Status: accepted for 0.8. Both packages create an instance per request, and the 0.7 server helpers
(`createNextI18n`, `<ComviProvider>`, `setRequestLocale`, `loadMessages`) are gone. The earlier
version is in git history.

## Context

`@comvi/next` and `@comvi/nuxt` answer the same questions: which locale is this request, what does
this URL look like in that locale, what does a server helper hand back. Next's middleware runs once
per request in its own runtime and a Server Component has no request object; Nuxt's route
middleware runs on the server and in the browser, and a Nitro route gets the H3 event. Written
separately, the two packages drifted in answers that no framework forces: `Accept-Language` with
`q=0` was honoured in one and ignored in the other, and the server helpers took the same option
under two names.

## Decision

### The parity contract

Same behaviour under the same settings. The public API converges wherever the framework does not
force a difference, and every remaining difference is named here with the constraint that forces it.
One implementation is not required; one specification is.

**Must match:** key fallback and the order locales are walked; namespace and fallback-chain loading,
on the server and after hydration; detection precedence (the URL, then query, then cookie, then
headers); redirects under the same routing policy; cookie control, and turning persistence off; the
outcome of a server render, a hydration and a locale change; behaviour when a catalog fails to load.

**May differ, each because the framework forces it:** how the integration is installed (a Nuxt
module with codegen, Next imports the app writes); composables against hooks; the Nuxt payload
against props across Next's Server-to-Client boundary; each router's own link component; how the
integration meets the request (an H3 event against Next's request APIs).

**Shared options share names.** An option present in both has the same name, values and default. A
capability present in one only is a documented limitation of the other, until the release that
brings it. A name is not shared when the meaning differs.

### Shared, with one implementation

- **Routing primitives.** `extractLocaleFromPath`, `stripLocalePrefix`, `formatUrl`, `finishUrl`,
  `splitPathAndSuffix`, `setQueryParamInSuffix`: segment-based locale matching, trailing-slash
  preservation, the `pathnames` slug lookup.
- **`Accept-Language` matching.** One `resolveAcceptLanguage`, whose rules are written out at the
  function: only the first parameter is read for `q`; an absent or unparseable `q` means most
  preferred; `q=0` and negative `q` are refusals and are dropped rather than ranked last (RFC 9110
  §12.4.2); a stable descending sort by `q`; then per tag, exact match, then base language, then a
  configured locale under that base language, all case-insensitively and in configuration order;
  `*` is not expanded; the configured spelling is what comes back.
- **The routing options schema.** `normalizeRoutingOptions(input)` decides the
  names, shapes and defaults of `locales`, `defaultLocale`, `localePrefix`, `localeCookie` and
  `localeDetection`; `findUnknownRoutingOptionKeys` makes a misspelt key a named error. Next's
  `createMiddleware` calls it; Nuxt's module calls the vendored copy at build time and bakes the
  result into the build (`#build/comvi.routing`). No input differs between the two: the cookie's default name is
  `comvi_locale` in both, the name `detect()` and `persist()` of `@comvi/core/plugins` read and write.
  `localeCookie` is `false`, a name, or `{ name, maxAge, secure, sameSite, domain }`;
  `localeDetection` is `false` or `{ order, redirectOn, queryParam, headerName, resolveAcceptLanguage }`. The URL
  path always comes first, the default order is `query`, `cookie`, `accept-language`.
- **Error messages** open with the name of the package that writes them (`[@comvi/next]`,
  `[@comvi/nuxt]`); a sentence two packages share keeps its words and changes only the prefix.

### Deliberately different, each with the constraint that forces it

- **Server helper names.** `getI18n({ locale, ns })` in Next, `useTranslation(event, { ns, locale })`
  in Nuxt: an async Server Component may not call a `use*` function, and a Nitro util is a `use*`
  composable that takes the event. Both return `{ t, locale, dir, i18n }`, and both take `ns` and
  `locale`.
- **Who creates the request's instance.** Next: `createGetI18n(options)` in the app's server module,
  one instance per request through React `cache()`. Nuxt: the module, from the app's
  `comvi.i18n.ts` options, one per request, destroyed when the request ends. Both are per request
  ([ssr.md](ssr.md)).
- **`<html lang dir>`.** Nuxt writes both when the module option `head` is on (the default). Next
  keeps them in the root layout, which the app owns and the library cannot reach from inside
  `<body>`.

## Consequences

**One place to fix a matching bug, and three suites that see it.**
`tooling/test-utils/acceptLanguageTable.ts` is the input table, asserted against the shared function
(`packages/locale-routing/tests/accept-language.test.ts`), against Nuxt's `resolveAcceptLanguage` and
against Next's middleware end to end (`tests/accept-language-parity.test.ts` in both packages).

**The routing-policy table** (`tooling/test-utils/routingPolicyContract.ts`: detection precedence,
cookie control, the server helper's `ns` rule, and the response table of the 0.8 routing contract:
status, `Location`, locale and the cookie written, for document loads and client navigations, under
`localePrefix` and `redirectOn`) runs against both adapters:
`packages/next/tests/routing-policy-contract.test.ts` (the middleware, and for a client navigation
the cookie the routing provider writes in the browser) and
`packages/nuxt/tests/routing-policy-contract.test.ts` (the route middleware and `useTranslation`).
Each runner counts the response rows it ran against the matrix: a row is left out only through a
`differs` entry in the matrix itself, with its reason.

**Sharing is by source, not by a published package.** `@comvi/locale-routing` is workspace-private:
Next's build inlines the source, and Nuxt commits a vendored copy under `runtime/_vendor/` because
`nuxt-module-build` transpiles `runtime/` file by file and leaves bare specifiers alone.
`packages/nuxt/tests/vendor-parity.test.ts` pins the copy byte for byte to the source
(`pnpm --filter @comvi/nuxt vendor` regenerates it).

### The 0.8 routing contract

The routing of both packages follows one written contract; this section is the record of its
decisions as implemented:

- **One option schema** (`RoutingOptions` of the shared source) with `pathnames` in it, and one
  validation: `validatePathnames` throws, naming the key and the locale, for every rule of the
  grammar. Codes and texts are one table (`ROUTING_ERRORS`); each adapter's
  message opens with its own package name. Next checks in `createMiddleware` in development, and
  in the server `defineRouting` in development and during `next build`; Nuxt at module build.
- **Unknown keys are errors**, at the top level and inside `localeCookie` and `localeDetection`, in
  both adapters, and every option's type and value domain is checked by one schema (the core's
  `checkRoutingOptions`). Every key and mode is implemented in both. A domain's own
  `localePrefix` (next-intl's per-domain mode) is Next only: there it replaces the routing's mode
  on that domain, in the middleware and in every URL whose destination is that domain (the
  browser reads it from the destination table, `Dest.m`). Nuxt, which generates its routes per
  mode at build, keeps `later` ("is not supported"): the shared `validateDomains` accepts the key
  only when the adapter passes `modes`.
- **Encoding.** The map is readable text; requests and the map are compared in one encoded form
  (each segment decoded where it decodes, then `encodeURIComponent`); generated slugs are emitted
  encoded.
- **The table that reduces a localized path to its page**: the locale's own value, then a key, then
  another locale's value of exactly one page, else the path goes as it is. It replaced a
  page-then-locale loop in which `/fr/info` could resolve to the page whose `de` slug was `/info`.
- **Locale selection** is one function both adapters call (`selectLocale`): the app's own detector
  (Next), the path prefix, the sources of `localeDetection.order` read in one pass, then under
  `as-needed` the default locale an unprefixed non-root path names.
- **`localeDetection.redirectOn: "root" | "all"`, default `"root"`, in both.** With `"root"` the
  cookie and the headers act on `/` only; `/about` is the default locale's URL and shows it. With
  `"all"` they act on every unprefixed path, and `/about` with a `de` cookie redirects to
  `/de/about` (next-intl's behaviour; @nuxtjs/i18n calls this value `"no prefix"`). A `query` source
  in `order` acts on every path in both modes. Under `always` and `never` the option is accepted and
  changes nothing. This replaced the one behavioural difference the packages had: Next redirected
  `/about` by the cookie, Nuxt served `en`.
- **One cookie rule.** A document load writes the locale it shows, except the default locale an
  unprefixed path names, which writes nothing (an opened link is not a choice of language). A named
  switch (`<Link locale>`, `push(href, { locale })`, `useSwitchLocalePath()`,
  `<NuxtLinkLocale locale>` to another locale) always goes to the locale-prefixed URL, the default
  locale's under `as-needed` included; that request writes the cookie and redirects to the public
  path. Next also writes in the browser when a navigation lands on a prefixed URL of another locale
  (the routing provider), because its middleware cannot tell a client navigation from a prefetch;
  Nuxt's route middleware writes it when a navigation lands on another locale's prefixed URL (the
  locale on screen changes), once the navigation commits. Nuxt lost the "from
  `/de/X` to `/X` is a switch" heuristic.
- **Redirects are 307 in both** (Nuxt gave 302), except where `redirectStatusCode` applies.
- **`trailingSlash` (5.7) in both:** every URL either adapter makes (links, the switch,
  canonical, hreflang, every redirect) goes through the core's stage 5; neither middleware
  redirects for a slash alone. The framework: Next's own `trailingSlash` redirects before the
  middleware, so a mismatch is the build error `slash_mismatch`; Nuxt and Nitro redirect on no
  slash and vue-router matches both spellings, so Nuxt has nothing to compare, and the one
  setting that breaks it, `router.options.strict` with `trailingSlash: true`, is the build error
  `slash_strict`. Nuxt also stopped redirecting `/de/` to `/de`.
- **`redirectStatusCode` (5.9) in both:** one core function, `redirectStatus(via,
writesCookie, configured)`, after the cookie decision; a redirect that drops the request's prefix
  counts as writing. A path-locale redirect that keeps the prefix writes no cookie, so a client without the cookie sees the configured status. Nuxt's server follows the
  middleware's redirect inside the same request and answers with its status; that run records
  nothing, and the browser's request for the `Location` writes the cookie. In the browser Nuxt's
  redirects have no status (a client navigation); the matrix's client rows read "redirected".
- **Layers (5.10, Nuxt only):** `comvi.i18n` is looked up in `_layers` (the app first), the first
  found wins, factories are not merged; a list or a map key from two layers is the build error
  `layer_merge`. Next has no layers.
- **`Routing<T, P>`** in Next is what `defineRouting` returns and every public function takes; the
  router methods take an options object (`push(href, { locale, scroll })`).
- **Repeated locales** in one list collapse to one, the first one winning (from two layers they
  are `layer_merge`);
  `useLocaleHead` puts `app.baseURL` between the origin and every path.

### Named differences and limits

- **Version floors.** Next `^15.5.29 || ^16.4.5`; Nuxt `^3.12.3 || ^4.0.0`:
  earlier Nuxt 3 releases render no page with a current Rollup (4.22 or newer, which Nitro installs today) (Nuxt 3.10–3.11 mark `tryUseNuxtApp` side-effect free, and Rollup 4.22+ compiles
  `useNuxtApp` into an unconditional throw), and 3.12.0–3.12.2 send a lower-case percent-encoded
  URL to a double-encoded one. TypeScript's `node10` resolution is supported by neither adapter
  (nor by any package), so no package ships `typesVersions`. The observations below on Nuxt 3.7.0
  are kept as they were made; the floor stands now run 3.12.3.
- **5.3 and 5.2.** The same answers as Next, through the
  same core: a page outside i18n bypasses i18n at its own URL, 404s under a prefix, is one
  unprefixed record of the route table (Next: a file outside `app/[locale]`); a locale switched
  off 404s from the prefix, otherwise one reselection among the locales where the page has a URL
  (Accept-Language read among those locales, not skipped). Decided for both adapters:
  - `to=""` / `href=""` is ALWAYS the inert link (`<NuxtLinkLocale>`, `<Link>`): what the helpers
    answer for a locale with no URL, never a link to the locale's home;
  - `switchLocalePath` keeps the current query and hash; @nuxtjs/i18n keeps both too
    (`src/runtime/routing/routing.ts` @ `32ea9fd1`, l. 83–114).
    Named differences:
  - **The locale query parameter after a switch.** Nuxt's `switchLocalePath` sets
    `localeDetection.queryParam` (`?lang=de`) to the target locale when the URL carries it; Next's
    `useSwitchLocalePath` keeps the query as it is (`?lang=en` stays on the `de` URL), because
    `queryParam` is a middleware option the browser does not receive. The prefix wins over the
    query (path > query), so the page is right; the stale parameter is only text. Named in the
    Next README.
  - **`useLocaleParams` works for any page in Nuxt; Next needs the page in `pathnames`.** Nuxt
    has a route table with a name per page and locale, so the router resolves an unmapped page's
    route in another locale from merged params; Next has no route table at runtime, and only a
    `pathnames` key tells which segment of a URL is which parameter.
  - **A page missing in the visitor's language does not change their language**: both adapters decide the cookie with the core's one rule (`recordsLocale`): a
    response that shows a page records its locale over the cookie's only where the page has a URL
    in the cookie's locale, or the navigation came from another locale of the same page (a
    switch), the reselection's redirect and its follow-up included. Next calls it in the
    middleware (document loads) and the routing provider (landed client navigations); Nuxt calls
    it from its pathnames module (`keepsCookie`, which reads the navigation's `from`). A new
    document load of a switch URL keeps the cookie (named limit).
  - Nuxt-only build rule `false_nested`: a nested section leaves i18n whole (every page `false`)
    or not at all, and a page with child pages cannot be `false` in one locale.
  - The template form of a link is the named route `{ name, params }` in Nuxt (Next:
    `{ pathname, params }`); numbers in Nuxt's params are written as strings (vue-router and typed
    pages accept them), then the same encoder and errors.
  - Translated values: `useLocaleParams(value)` (Next: `<LocaleParams value>`); in Nuxt they
    belong to the calling component while it is active. A switch rendered before the page sets
    them (in `app.vue` or a layout) has the slug on screen in the server HTML until hydration.
    `definePageMeta({ localeParams })` has no such limit: a global route middleware calls it
    before the page renders, with the page's own data function.
    In Next a switch inside `<LocaleParams value>` has the translated slug in the server HTML;
    one in a layout is a parallel route with a file for the page, because a Next layout gets no
    params of the page and nothing renders between the two.

- **5.4, 5.6, 5.9 `Link`, 5.11 in Next.** The answers are the core's, the same as
  Nuxt's (the shared matrix's domain rows run in Next). Next-specific, recorded:
  - Next has no build-time view of the request's host in the browser: the server
    `<I18nProvider>` reads the domain the middleware hands over (`x-comvi-domain`: a token, the configured host of the request's domain or `""`, mapped back to `routing.domains` on the server, never parsed for a scheme or an authority) and gives the browser a table of destinations, data only, so the
    server HTML and the hydrated page agree and the browser ships no domains code. A page under it
    renders per request when a locale is listed by two domains (named limit); with every locale on
    one domain the provider reads no request. Nuxt reads `Host` (`X-Forwarded-Host` with
    `trustForwardedHost`) on the server, keeps the matched configured domain (or `""`) and hands it
    to the browser in the payload; `useRequestURL()` gives development's protocol only.
  - The routing object carries `use` (functions): `<I18nProvider routing>` hands the browser the
    routing without `use` and `domains`; an app cannot pass that routing to a Client Component as
    a prop (named limit, Next only).
  - A link to another domain is a plain `<a>` (no prefetch, a full navigation) and `push` is
    `location.assign`; neither writes the cookie, the destination's middleware does.
  - `getPathname`, `createRedirect` take `domain` (the request's host) on the server; a locale that
    domain serves gets a relative URL; without `domain`, or with a host that is no configured
    domain, each locale's home, absolute.
  - `alternateLinks`' `origin` (middleware-only) is checked in development by `checkUse`; in
    production the middleware throws `link_origin` at creation when there are no `domains` and
    the origin is missing or not an origin (the same `isSiteOrigin` rule); `next build` never
    evaluates the middleware. `output: "export"` with domains is `domain_static`, the
    shared code Nuxt's `nuxt generate` with domains throws too (the command named in the message).

- **How domains and `alternateLinks` are switched on **, the one permanent
  difference between the adapters: in Nuxt by module keys (`domains: [...]`,
  `alternateLinks: true`), since the module knows the configuration at build time and leaves out
  what is unused; in Next by import (`defineRouting({ ..., use: [domains()] })`, then
  `createMiddleware({ ...routing, use: [...routing.use, alternateLinks()] })`), since a runtime option cannot keep code out of the Edge bundle. So the
  allowed-key lists differ: Nuxt has `alternateLinks` and no `use` or `detectLocale` (a function
  does not serialize in `nuxt.config`); `createMiddleware` has `use` and no `alternateLinks`, and
  `alternateLinks: true` there is an error that points to `use`. In Nuxt the build
  template imports the domains and `Link` code only for those keys: `domains: [...]` (both sides,
  the browser needs the destinations) and `alternateLinks` (`{ origin }` without domains, `true`
  with them; the server build only). The core's plugin values are the same in both adapters;
  only how they are selected differs.
- **`[...name]` and the empty path.** In Nuxt a `[...slug]` page matches the empty rest (`/docs`
  shows `pages/docs/[...slug].vue`, observed on Nuxt 3.7.0 and 4.6.2); in Next that is
  `[[...slug]]`. The contract keeps each framework's meaning of its own file name.
- **Encoded route records in Nuxt.** Nuxt 4.6.2 matches a record against the encoded path, Nuxt
  3.7.0 against the decoded one (the same vue-router matcher underneath). A
  translated path outside ASCII is registered encoded, with its readable form as an alias, so
  both match; a request with a lower-case escape (`%c3%bc`) is redirected once to the
  upper-case form the core emits (the map's records are case-sensitive).
- **Case outside the map.** The map's records, and every page the
  Nuxt module lists itself, are registered case-sensitive in both adapters (`/de/artikel/NEU` is
  a slug, not the literal sibling `/artikel/neu`). A URL that differs only in case from a page
  that overlaps nothing of the map (`/de/HELP`) is served by vue-router's default in Nuxt and is
  a 404 from Next's file router.
- **Unmapped pages.** Next cannot see its files: a file outside the map that overlaps a record or
  key of the map must be listed with `{}`. The Nuxt module lists such a page itself (and every
  page that overlaps a listed one, so that vue-router's bonus for a case-sensitive segment ranks
  them as the map does); an `alias` of an unlisted page that overlaps the map is a build error.
- **A malformed percent-escape** (`%ZZ`, a lone `%`) is off the map in both adapters and passes
  through untouched, no redirect and no rewrite. vue-router then matches it as a parameter of a
  map record in Nuxt (`/de/artikel/%ZZ` renders the `[slug]` page with `%ZZ`); Next's route
  matcher throws on it.
- **File-tree rules.** `[id]` and `[slug]` at one level, or a page next to its `[[...x]]`, are
  Next build errors that Comvi does not repeat; Nuxt has no such rule, and two Nuxt pages with
  one route name (`p/[id].vue` and `p/[[id]].vue`) are a build error of the module.
- **Pages that are not pages.** Next's middleware skips `/api`; Nuxt's `useTranslation(event)`
  resolves the locale by `order` without the implied default (an API path is not a locale's URL).
- **Static hosting** (`nuxt generate`, Next `output: "export"`), in two phases:
  - _the first document_ is a file, with no server middleware: `redirectOn` has no effect, no
    response writes the cookie, and the page shows the locale its file was generated in. A
    generated Nuxt page starts from its payload and skips the route middleware at hydration, so
    opening even `/de/about` leaves a stale cookie as it is. The Nuxt module adds what a file can
    do (`src/static-site.ts`); a Next export has none of it:
    - `/` carries one inline script, which selects the locale as the server does for `/` (`order`,
      the query, the cookie, `navigator.languages` through the server's own matcher), writes the
      cookie and goes to that locale's root. The `header` source cannot be read in a page. A
      crawler is told by its user agent: on a server it names no language.
    - `/` under `always`, and with `pathnames` a page's path of another locale
      (`/de/about` → `/de/ueber-uns`), are written as a meta-refresh, which drops the query. Only
      where the app has no answer of its own (a file in `public/`, a page, a redirect, an error).
      `public/` is read at its source: Nitro copies it after the prerender, never over a page.
    - the default locale's prefixed URL (`en/about/index.html`) is a meta-refresh to `/about`
      (observed on Nuxt 3.7.0 and 4.6.2). It records the choice, or `/` would send the visitor
      back.
    - with `ssr: false` every URL has one empty page, on a server too. It carries the script, which
      acts on the root path and sets the URL with `history.replaceState()` before the app starts;
      under `never` it writes the cookie on any path, with `pathnames` on the root only (a path
      can name its locale, which a server asks first). Under `as-needed` it records the choice at
      `/en/…`, as the server's redirect does.
  - _later navigations_ in the same tab run in the browser: Nuxt's route middleware (cookie and
    query only, see the next item) and Next's routing provider record a landed navigation to
    another locale's prefixed URL as on a server. A Next app with `output: "export"` still checks
    its routing during `next build` (the server `defineRouting`).
- **`redirectOn: "all"` on a client navigation in Nuxt** reads the cookie and the query only: the
  route middleware runs in the browser, which cannot read request headers (`Accept-Language`, a
  custom header). Next's client navigation reaches its middleware, which reads them. The
  difference shows only when the cookie source is off or names nothing; a document load reads
  the headers in both. A row of the matrix records it (`differs.nuxt`); no carrier is built.
- **Who writes the cookie.** On the server, both write it for a document request only
  (`Sec-Fetch-Dest` absent or `document`; next-intl's rule): a prefetch or a background fetch of a
  page records nothing. In the browser, both record a navigation that LANDS on another locale's
  prefixed URL: Next's routing provider (the last committed locale kept outside the `[locale]`
  segment, which Next remounts on a locale change; the deployment `basePath` taken off first),
  Nuxt's route middleware once the navigation commits (an aborted navigation writes nothing). A
  plain `next/link` or `NuxtLink` to `/de/about` is therefore recorded at once; a plain link to an
  unprefixed URL records nothing, and a plain link to the default locale's prefixed URL under
  `as-needed` (`/en/about`) lands on `/about`, unprefixed, and records nothing either: only the
  named switch (`<Link locale>`, `push(href, { locale })`, `useSwitchLocalePath()`,
  `<NuxtLinkLocale locale>`) records the default locale. Any Back or Forward from another
  locale's page that lands on the default locale's unprefixed URL records the default locale in
  both, however that entry was first reached: Nuxt reads vue-router's history entry,
  which is the target's during a traversal; Next's routing provider sees the `popstate`. Back
  across a full page load (a switch, a reload, then Back to the unprefixed URL) records nothing:
  the browser loads that document again (or restores it from its cache), and the server never
  records an implied URL. In Nuxt the rule
  follows the prefix mode: under `as-needed` and `prefix-and-default` Back or Forward to any
  unprefixed URL, `/` included, shows and records the default locale without reading the cookie or
  a locale query parameter; under `never` and `always` it detects the locale as any other
  navigation does. Next records the default locale on Forward to a cached `/` too.
- **`withComvi()` refuses next.config `i18n`** (the Pages Router option): Next only; Nuxt has
  no such second configuration place.
- **An unknown locale.** Next: `getI18n({ locale })` answers `notFound()`, and `getPathname`
  and `getAlternates` build the URL of an unknown locale as given, with a warning in production
  too; `useSwitchLocalePath()` gives `""` and `redirect` throws `unknown_locale`. Nuxt:
  `useLocalePath()`, `useSwitchLocalePath()` and `<NuxtLinkLocale locale>` give no URL (`""`, an
  inert link) for a locale outside `locales`, with a warning in development; the server's
  `useTranslation()` throws a `RangeError`.
- **`trustForwardedHost: true` without `domains`** is a configuration error in both
  (`trust_without_domains`, the core's check): it has no effect there.
- **`setLocale()` in Nuxt outside a navigation writes the cookie.** An explicit API call is a
  named switch; Next has no such call (the URL is the locale there).
- **`never` with a page `false` in one locale** is refused in both with the core's one code and
  sentence, `unprefixed_false` ("cannot be `false` where locales share one unprefixed route
  table (`localePrefix: "never"`): one URL serves every locale there"). Only the place differs:
  Next names `pathnames["/about"]["de"]` (`defineRouting`, `createMiddleware`), Nuxt's module
  `comvi.pathnames["/about"]["de"]` at build. So neither adapter ever answers a request for such
  a page, and the cookie rule has no never-only branch.
- **`never` with `localeCookie: false`.** A switch goes through the prefixed transit URL in both,
  and nothing carries the choice past its redirect: the public path shows what detection says.
- **Where a configuration error is reported.** Next: `defineRouting` on the server in
  development and during `next build` (a bad option fails the build; build messages are codes,
  listed in the README), never at production runtime; `createMiddleware` and the browser in
  development only. Options only the middleware sees
  (`localeDetection.*`, `detectLocale`, `use`) and a raw config passed straight to
  `createMiddleware` are therefore checked in development only, except `use_missing` (domains
  data without the plugin) and `link_origin` (no usable origin, no domains), which
  `createMiddleware` throws in every build. Nuxt: at module build; every
  option is baked into the build (the module writes no runtime config, and setting
  `runtimeConfig.public.comvi` is a build error), so the environment cannot change one.
- **What a link's href names (0.8).** Next's `<Link>`, router and `getPathname` take a key of
  `pathnames` (or a path without a locale prefix) or `{ pathname: key, params, query, hash }`,
  next-intl's contract: a URL written with a locale's prefix, a relative href and an external URL
  go to Next as written (a prefix of another locale than the link's warns in development), and a
  `javascript:`, `vbscript:` or `data:` URL has no URL. Nuxt's `useLocalePath` still reads a prefixed path in its locale.
- **A query-only route object.** `{ query: { tab: "x" } }` keeps the page on screen in both (a
  vue-router location is relative to the current route; Next resolves a `UrlObject` without
  `pathname` against it, which `<Link>` now hands over unchanged).
- **`_NEXTSEP_` in a captured segment.** Next's own route matcher strips a leading `_NEXTSEP_`
  from a parameter value (`/en/p/_NEXTSEP_q` gives `id = "q"`), with or without Comvi; the
  core captures the segment as written, and a Next page receives Next's value.
- **`<LocaleParams>` needs a listed page in Next.** Next's `<LocaleParams>` and
  `useSwitchLocalePath()` work on the page's URL text through the core's map: the middleware and
  `<Link>` never see a route record, so a page's parameters are known only when its key is in
  `pathnames` (`{}` is enough). On a page that is not listed `<LocaleParams>` throws
  `param_unknown` in development (no silent no-op) and gives no switch URL in production. Nuxt's
  `useLocaleParams` works for any page, because vue-router knows every route's parameters.
- **A reselection's follow-up request.** The reselection itself writes no cookie, and a
  page that has no URL in the stored cookie's locale never changes it (`recordsLocale`): the follow-up request for the prefixed URL writes none, in both.
- **`href=""` is "no URL".** The path functions return `""` where a page has no URL
  in a locale. `<Link href="">` renders the inert link with or without `locale`, and
  `push("")`, `replace("")` and `prefetch("")` make no router call, as `<NuxtLink to="">` renders
  no `href` in Nuxt. `<Link href="">` without `locale` is the current locale's
  root.
- **A custom Accept-Language matcher.** Next calls the function the app passes. Nuxt copies its
  source into the build (runtime config carries JSON only), so it must be self-contained: a
  function that closes over an import fails with a reference error at its first request.

### An explicit locale switch always wins

The cookie is the record of the user's explicit choice, and a URL that names no locale — the
default locale's under `as-needed`, every URL under `never` — is resolved from it. A switch to such
a URL was therefore answered with the locale being LEFT: `/de` → `/` bounced back to `/de` in both
packages. Both now end a switch with the user on the locale they chose and the cookie saying so:

| what the user does                              | next                                                                                    | nuxt     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| switches locale (router / link naming a locale) | lands on that locale's public URL; cookie records it                                    | the same |
| first visit, no cookie                          | detection, as before                                                                    | the same |
| direct visit to `/`, cookie says `de`           | redirected to `/de`, as before                                                          | the same |
| direct visit to `/about`, cookie says `de`      | `redirectOn: "root"`: serves `en`, keeps the cookie; `"all"`: redirected to `/de/about` | the same |

**`@comvi/next` only.** Under `never` with `pathnames`, a URL that is a
localized slug of exactly one locale (not a slug two locales share, not another page's key) names
that locale, ranked just before `accept-language` in `localeDetection.order`. So "resolved from the
cookie" still holds whenever the cookie is set (default order); a visitor without one gets the slug's locale rather
than a redirect to the default locale's URL, and with `localeDetection: false` the slug decides.
Nuxt does the same: the route middleware and the plugin pass the slug's
locale to the shared selection (`detect.ts`); `useTranslation(event)` in a server route does not
read it (a server route is not a page).

Since 0.8 the mechanism is the same: a named switch goes to the locale-prefixed URL in both
(above). Before, Nuxt's middleware, which runs in the browser on every navigation, recognised a
navigation from a locale-prefixed URL to the same page without one as the switch. Next's runs on the
server only, behind a client router cache keyed by URL: an unprefixed URL may already be cached as
the redirect an earlier prefetch was answered with, and a cached navigation sends no request at
all. So a next switch navigates to the locale-PREFIXED URL (`/en/about`, which the middleware
canonicalizes to `/about` and records), writes the cookie in the browser as well, and never
prefetches a link to another locale. Writing the cookie alone was tried first and failed in a real
Next 15 app for exactly the cache reason. Pinned by `packages/next/tests/locale-switch.test.tsx` and
`packages/nuxt/tests/locale-switch.test.ts`, both of which run the real middleware.

**The next middleware records a page the browser loads, not a client-router fetch.** Next 16 re-prefetches the links of the page being left after a
navigation, and the middleware cannot tell a prefetch from a navigation (Next removes
`Next-Router-Prefetch` before middleware runs). So the middleware writes the cookie only for a
request whose `Sec-Fetch-Dest` is absent or `document`; every client-router fetch, a redirect
included, writes nothing. A named switch records itself in the browser before it navigates, and
the routing provider records a client navigation that lands on another locale's prefixed URL (see
"Who writes the cookie" above). The routing provider also replaces a prefix the mode does not want
with the public URL, which is the middleware's own redirect applied in the browser (Next 16 keeps
the URL asked for when it answers a repeated switch from its cache). Pinned by
`packages/next/tests/middleware-records-loads.test.ts`, `locale-switch.test.tsx`,
`canonical-url.test.tsx` and the smoke scenario 11e (a plain `next/link`, back and forward, on
Next 15.5.29 and 16.4.5).

### One cookie name

The default cookie was `NEXT_LOCALE` in `@comvi/next` (next-intl's name) and `i18n_locale` in
`@comvi/nuxt` (Comvi's own older name), while `@comvi/core/plugins` used `comvi_locale`. The names are unified before 1.0, so it is one name: `comvi_locale` in all three. The default
lives in `DEFAULT_LOCALE_COOKIE` of the shared routing source, a copy of the core's `LOCALE_KEY`
rather than an import, because the Edge middleware graph stays core-free
(`packages/next/tests/middleware-edge-graph.test.ts`); `packages/next/tests/routing.test.ts` and
`packages/nuxt/tests/module.test.ts` pin the two equal. An app migrating keeps its visitors' choice
by naming its old cookie: `localeCookie: { name: "NEXT_LOCALE" }` from next-intl,
`localeCookie: { name: "i18n_redirected" }` from @nuxtjs/i18n (its default, `src/constants.ts`),
`localeCookie: { name: "i18n_locale" }` from an older `@comvi/nuxt`.

## Alternatives rejected

- **A published shared package.** It would have to be versioned and supported for a surface no user
  should import. Workspace-private plus inlining gives one implementation with nothing to keep
  compatible.
- **Nuxt importing `@comvi/locale-routing` from `runtime/`.** The bare specifier would ship as is and
  fail to resolve in the app. The vendored copy is the inlining.
- **Leaving two `Accept-Language` matchers because they agreed.** They agreed on the day they were
  measured, not the release before.
- **Unifying the prefixless-path behaviour by picking one.** It got an option instead
  (`redirectOn`), with one default in both packages.
- **A shared framework-integration abstraction.** A middleware factory and a Nuxt module have
  different inputs, lifetimes and failure modes.
- **Taking one adapter as the reference.** A reference adapter is a second copy of the specification;
  the tables are the reference.

## Where it lives

- the shared primitives, `resolveAcceptLanguage`, `normalizeRoutingOptions`,
  `checkRoutingOptions`, `validatePathnames`, `resolvePath`, `selectLocale`, the error table
  `ROUTING_ERRORS` and the allowed-key lists — `packages/locale-routing/src/index.ts`
- the vendored copy and its parity gate — `packages/nuxt/src/runtime/_vendor/locale-routing.ts`,
  `packages/nuxt/scripts/vendor-locale-routing.mjs`, `packages/nuxt/tests/vendor-parity.test.ts`
- the shared tables — `tooling/test-utils/acceptLanguageTable.ts`,
  `tooling/test-utils/routingPolicyContract.ts`
- locale resolution — `selectLocale` of the shared source, called by `createMiddleware` in
  `packages/next/src/middleware/createMiddleware.ts` and by `packages/nuxt/src/runtime/utils/detect.ts`
  (the route middleware, the plugin and the Nitro utils)
- the server helpers — `createGetI18n` in `packages/next/src/server/getI18n.ts`; `useTranslation` in
  `packages/nuxt/src/runtime/server/utils/useTranslation.ts`
- the error prefix rule — `tooling/test-utils/errorStems.ts`, asserted by
  `packages/nuxt/tests/error-stems.test.ts` (and by the editor, CLI and Vite plugin suites)
- the allowed keys, walked against the matrix — `routing-allowed-keys.test.ts` in both packages;
  the error table, walked against its fixtures — `packages/locale-routing/tests/config-errors.test.ts`

## Related

[SSR across frameworks](ssr.md) · [`@comvi/next` README](../../packages/next/README.md) ·
[`@comvi/nuxt` README](../../packages/nuxt/README.md)

## Nuxt-only

- **Build codes only Nuxt has** (its page tree is known at build; Next has no route table):
  `missing_page`, `name_suffix`, `duplicate_name`, `alias_overlap`, `alias_locale`,
  `listed_page`, `unsupported_page`, `root_optional`, `page_meta`, `early404`,
  `prefix_page`, `prefix_reserved`, `false_nested`, `layer_merge`,
  `no_locales`, `no_default_locale`, `slash_strict`, `locale_page` (a page with a `locale`
  parameter: Next's `[locale]` segment is the app's own) and `domain_shared_render` (a prerendered
  or cached page under domains; `domain_static` is the shared code for a static build).
- **hreflang is the locale's code in both**, in the head and in the `Link` header; Nuxt's locale
  object `language` sets `<html lang>` and `og:locale` only.
- **`useLocaleHead({ origin })`** is Nuxt's name for the origin `alternateLinks({ origin })` takes;
  unset, it is `comvi.alternateLinks.origin`; never the request's host.
- **The route middleware leaves `/api`, `/api/…`, `/_nuxt`, `/_nuxt/…` and `/__nuxt…` alone** (Next's matcher
  is the app's).
- **A name the router cannot resolve** (`localePath({ name: "x" })`, a missing required param) is
  `""` in Nuxt, as a page of the map; Next has no named routes.
