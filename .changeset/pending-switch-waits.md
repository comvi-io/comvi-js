---
"@comvi/core": patch
"@comvi/react": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/vue": patch
---

A locale switch that is still loading, `detect()`'s included, no longer leaves keys or the wrong language on the page:

- In the browser, `useI18n(ns).isLoading` stays `true` when the fallback's catalog of `ns` failed and the new locale's is already in, until the switch lands. Both flags were `false` there, so the component showed its keys.
- In Vue and Solid, a server render that waits for its namespace also waits for the switch to land or fail. It could end in the fallback language while the instance went on to the new one, or with keys when a later `setLocale()` overtook the switch.
