---
"@comvi/nuxt": patch
---

A language switch in `app.vue` or a layout now has the translated slug in the server HTML. It renders before the page's `<script setup>` calls `useLocaleParams()`, so in 0.8.0 its link named the slug on screen until the page had hydrated. Once the app has rendered, the server now makes each switch link again from the page's final values and rewrites its anchor: a `<NuxtLinkLocale locale>` by a marker it removes again, a `useSwitchLocalePath()` URL in every `<a href>` that names it (a hand-written anchor with exactly that URL included). Hydration renders the links the server rewrote as the server wrote them, then they follow the values again. A switch URL printed as text, used in another attribute or extended keeps the slug on screen in the server HTML; see the `useLocaleParams` section of the reference.
