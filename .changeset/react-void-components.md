---
"@comvi/react": patch
---

`<T components={{ br: "br" }}>` renders `<br/>`. An empty tag passes no children through `components`, so a void element (`br`, `hr`) renders, as in `@comvi/vue`, and a component on an empty tag gets `children` `undefined`.
