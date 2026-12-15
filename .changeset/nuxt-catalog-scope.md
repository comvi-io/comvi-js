---
"@comvi/nuxt": patch
---

A custom loader that requests a URL of the app's own server that no server route answers no longer makes the server render a page for it. In 0.8.0 that page called the loader again, and without the `x-comvi-catalog` header the renders nested without end.

- On the server, each call of the loader runs in its own asynchronous context (Node's `AsyncLocalStorage`). A request made in that context that no server route matches gets a 404 with `cache-control: no-store`, before Nitro's route cache and before any render. The load fails with `load_failed`, with or without the header.
- A Nitro route that serves a catalog request and calls `useTranslation(event)` gets a failed load, and the loader does not run again.
- A visitor's request that carries `x-comvi-catalog` gets the page, an error page included.
- Where `AsyncLocalStorage` is not available, the 0.8.0 header contract applies unchanged.
