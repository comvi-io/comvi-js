---
"@comvi/core": patch
"@comvi/react": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/vue": patch
---

A page rendered in one language on the server hydrates without a mismatch when the browser switches to another at once (`detect()`), also for a namespace of the `namespaces` option. Its new catalog was already loading at the hydration, so `isFetching` was `true` where the server had rendered `false`, and after a failed load on the server `isLoading` too. React and Vue reported the mismatch, and in Solid the "unavailable" text stayed until the switch landed. Both flags now start as on the server and follow the switch once the first component with a `useI18n()` has mounted. A part of the page hydrated after that (a later Suspense boundary, lazy hydration) still reads the live flags, and a new language that is in place before the hydration still renders at once.
