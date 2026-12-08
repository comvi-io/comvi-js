---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

`useI18n()` and `useI18n(ns)` return a fourth flag, `isFallback`: the text renders, but from a fallback locale's catalog alone, because no catalog of the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in place. Before, a failed load of the locale's own catalog was invisible once a fallback locale's catalog was in: `isReady` true, `isLoading` false. `isFallback && !isFetching` means that catalog failed to load or does not exist; when a loader is configured, `i18n.load(ns)` retries, so a component can offer a retry beside the text. It is `false` when nothing is usable (`isReady` covers that), when a parent's catalog is in, and when the fallback locale is the locale itself. With no argument it is true when it holds for `default` or one of the `namespaces` option's, each judged on its own, so it can be `true` while another of them still loads (`isReady` `false`). React and Svelte return a plain value, Vue a computed ref, Solid an accessor; the Next.js server hooks compute it from the request's instance.
