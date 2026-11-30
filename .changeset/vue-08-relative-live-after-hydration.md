---
"@comvi/vue": minor
"@comvi/nuxt": minor
---

`useFormat().relative()` in a hydrated component moves to the browser's clock at the component's mount: the mount re-renders what called it once, as in React, Solid and Svelte. Before, it kept the server's handed-over clock until something else re-rendered the component.
