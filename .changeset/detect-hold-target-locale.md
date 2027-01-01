---
"@comvi/core": patch
"@comvi/react": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/vue": patch
---

With `detect()` and a `loader`, an app that renders before `i18n.ready` no longer downloads the catalog of the `locale` option as well as the detected one: `useI18n()` loads its namespace for the detected locale. The `locale` option's catalog still loads when the detected locale fails to load, and when it is the `fallbackLocale` or a parent of the detected locale (`en` for `en-GB`). So while the detected locale loads, a component that has to load its namespace no longer shows the `locale` option's text in between, unless that locale is the fallback.

Still downloaded during the detection: the catalog `i18n.load(ns)` asks for, in the locale on screen; and the `locale` option's for a component that mounts after the app's own `setLocale()` replaced the detected locale, while that one is loading.
