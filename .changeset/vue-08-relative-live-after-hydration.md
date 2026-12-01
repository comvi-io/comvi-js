---
"@comvi/vue": minor
"@comvi/nuxt": minor
---

`useFormat().relative()` in a hydrated component moves to the browser's clock at the component's mount, as in React, Solid and Svelte: the hydration renders the server's text, and at the mount a render, `computed` or effect that read `relative()` runs once more on the browser's clock (a `watch(() => relative(x))` fires once then). A value computed once in `setup` stays the string it was. A call with an explicit `now` reads no clock and is not re-run. Before, a hydrated component kept the server's handed-over clock until something else re-rendered it.
