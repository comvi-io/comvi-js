# One catalog store per server process, and none by default

Status: accepted for 0.8.

## Context

A server that renders an instance per request needs the catalogs of the CDN without fetching them
per request, and without a copy per request: the compile cache is keyed by the identity of the
catalog object, so a copy compiles every message again. A spike measured what such a
server needs: requests for one URL share one fetch, a request never waits for a revalidation
(stale-while-revalidate), a failed revalidation keeps the last good catalog, and the `fetch` is the
server's own (a keep-alive agent). The CDN publishes `<base>/<locale>.json` and
`<base>/<ns>/<locale>.json` with `max-age=30, must-revalidate` and an ETag; its worker answers
`OPTIONS` without `Access-Control-Allow-Headers` and exposes no header, so in a browser a
cross-origin ETag cannot be read and `If-None-Match` would need a preflight the worker refuses.

The first design put a store in every `cdn()` loader by default, one per tab in a browser and one
per process on a server. Measured, that default costs what the `core-icu-cdn-store` size row
measures over `core-icu-cdn`: +165 B min+gz (5,055 against 4,890 B), in every browser bundle that
loads from the CDN, and `core-icu-cdn` had 5 B left under its size ceiling (4,900 against
4,910 B). The size ceilings are not raised for the store.

## Decision

- **`createCatalogStore({ ttl })`** (default 60 s) keeps, per URL, the catalog, its ETag and when
  it was fetched. Concurrent requests share one fetch, and no caller's abort reaches it (the fetch
  has its own timeout; an instance stops waiting on its own signal). A catalog younger than `ttl` is
  answered without a request; an older one is answered at once while one conditional GET runs behind
  it. A 304 keeps the same object, so its compiled messages survive; a 200 replaces it; a failure
  keeps the last good catalog. A 304 and a failure both restart the `ttl` clock, so a failing CDN is
  asked again once per `ttl`, not once per request. A failed fetch with nothing stored is not
  remembered: the instance remembers its failed pairs.
- **The store is opaque** `CatalogStore` exposes nothing callable: it is
  made by `createCatalogStore()` and taken by `cdn()` and `api()`, which reach it through an
  internal seam. Its shape (the key, the fetch tuple) can change in any release without breaking
  an app, and a store an app wrote cannot exist to break. A custom store can be added later as a
  documented interface; opening the type now could not be taken back.
- **No default store.** `cdn(base)` without `store` is the plain loader: each load is its own
  request and the caller's abort cancels it; the browser's HTTP cache revalidates. A server passes
  ONE store to every instance's loader. The SSR bindings create that store for the app. A default
  store would cost the +165 B above in every browser bundle.
- **`fetch` is injected** (`cdn(base, { fetch })`).
- **`api(base, { key })`** reads `GET <base>/v1/translations?locales=<locale>&namespaces=<ns>` with
  `Authorization: Bearer <key>`, the platform's public route for runtime loaders, and answers
  `namespaces[ns][locale]` of the body, reading own properties only; a body without the pair fails
  with its own message. In a store its catalogs are kept under the SHA-256 of the key, never the key
  itself, so no store holds the credential and two projects behind one URL never share a catalog.
  Where Web Crypto is missing (or `digest()` fails) the loader does not use the store: a counter
  per loader, the earlier fallback, starts at the same number in every loaded copy of the core, so
  two copies sharing one store could serve one project's catalog to the other. It is for servers and scripts: a key in a
  browser bundle is readable by anyone.
- **Application code only creates a store and passes it on.** A failed first fetch removes its entry, so
  failed URLs do not accumulate in a process-level store.

## Consequences

- An instance per request costs no fetch and no compile on a warm store: S8 (`node scripts/perf.mjs
--ssr`) counts 0 fetches and 2 catalog objects (two locales) across 20,000 requests. With
  `ttl: 0` there is one revalidation in flight per catalog at a time: sequentially every request
  starts its own conditional GET, at 16 concurrent requests they coalesce, and S8 prints how many
  304s it took for how many requests, with the same two objects throughout. The unit suite gates
  the counts (`tests/cdn/store.test.ts`); req/s are informational.
- A browser app that wants instances in one tab to share fetches passes a store too; in a browser
  it never sends `If-None-Match` (the ETag is not readable cross-origin), so no request leaves the
  CORS-safelisted set.
- A signal that is already aborted is refused before any request, with or without a store. With a
  store, a caller that aborts later stops waiting through its instance (whose flight settles on
  its own signal); a direct caller of the loader waits for the shared fetch.

## Alternatives rejected

- **A module-wide store in every bundle** (the first design): over the size ceiling, for a browser
  that gains little from it (one instance per tab, HTTP cache revalidation).
- **A server-only default through a `node` export condition**: the same specifier would behave
  differently by bundler conditions, and the dev and production builds would need a third variant.
- **Revalidating before answering**: a request would wait on the CDN whenever `ttl` expired. S8
  prints both the warm and the revalidating rates side by side; they are informational and move
  with machine load, so no ratio is recorded here.

## Where it lives

`createCatalogStore`, `cdn`, `api` and the internal `mk` in `packages/core/src/cdn.ts`;
`buildSsrScenarios` and `runSsr` in `scripts/perf.mjs`; `packages/core/tests/cdn/store.test.ts`.
