---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
---

**BREAKING** — `useI18n()` and `useI18n(ns)` return three booleans over the namespaces they observe (`ns` when given, otherwise `default` and the `namespaces` option's): `isReady` (new: every one of them has a usable catalog of the locale on screen, a parent or a fallback locale), `isFetching` (one of them is loading, or the hook's hold is about to load it; 0.7's `isLoading` counted the loads in flight across the whole instance) and `isLoading`, which is now `!isReady && isFetching`: no usable catalog yet and one is loading, so render a placeholder. `if (isLoading) return <Skeleton />` is right at a first load, at a retry through `i18n.load(ns)` and during a locale switch, where the text on screen stays. `isLoading` no longer covers a load beside usable text (a switch, a background load): that is `isFetching`, for a busy indicator beside the text or to wait before rendering. `isReady` and `isLoading` both `false` means an observed namespace has no usable catalog and nothing is loading (a failed load, or no loader): render the component's fallback content. React and Svelte return plain values, Vue computed refs, Solid accessors.
