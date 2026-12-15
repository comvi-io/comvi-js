---
"@comvi/nuxt": patch
---

A language switch in `app.vue` or a layout now has the translated slug in the server HTML. It renders before the page's `<script setup>` calls `useLocaleParams()`, so in 0.8.0 its link named the slug on screen until the page had hydrated. Once the app has rendered, the server now rewrites the `href` of each link from `useSwitchLocalePath()` or `<NuxtLinkLocale locale>` that the page's values change, and sends those values to the browser, so hydration renders the same link with no mismatch. A switch URL printed as text before the page's setup still has the slug on screen in the server HTML.
