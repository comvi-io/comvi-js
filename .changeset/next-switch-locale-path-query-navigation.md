---
"@comvi/next": patch
---

`useSwitchLocalePath()` in a layout now gives the query and the hash of the page the browser is on after a client navigation to another path. Before, it kept the query of the page it first rendered on: from `/uk/products/2?color=red` to `/uk/products`, the switcher still linked to `/products?color=red`, and the other way it dropped the new query. A change of the query or the hash alone, on the same path, still shows at the switcher's next render.
