---
"@comvi/next": patch
---

`<LocaleParams value>` takes `children`: a `useSwitchLocalePath()` switcher inside it has the page's translated slugs during the render, so the server HTML has the right links, streamed or not. For a header in a layout, render the switcher in a parallel route with a file for the page (REFERENCE.md, "A switcher in the header"). With `children`, `value` can be `null` or `undefined`, which keeps the slug on screen. Without `children` it works as before: the values reach the switchers after hydration. One change with several of them on a page: when the one in use unmounts, the values of another that is still mounted apply again.
