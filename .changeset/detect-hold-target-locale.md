---
"@comvi/core": patch
"@comvi/react": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/vue": patch
---

With `detect()` and a `loader`, an app that renders before `i18n.ready` no longer downloads the catalog of the `locale` option as well as the detected one: `useI18n()` loads its namespace for the detected locale. The `locale` option's catalog still loads when the detected locale fails to load, and when it is the `fallbackLocale` or a parent of the detected locale (`en` for `en-GB`). `i18n.load(ns)` called during the detection still loads for the locale on screen.
