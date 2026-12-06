---
"@comvi/vue": patch
---

`<T :components="{ b: 'strong' }">` renders the tag's content on every supported Vue (`^3.5.0`): a tag name (or `{ component: "strong", props }`) is given the content as children, on the client, in SSR and after hydration. A component given as the tag gets the content as its default slot.
