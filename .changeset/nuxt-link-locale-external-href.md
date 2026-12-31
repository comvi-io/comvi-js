---
"@comvi/nuxt": patch
---

`<NuxtLinkLocale>` takes `external` and `href` as `<NuxtLink>` does.

- With `external`, the link is passed on as written: `<NuxtLinkLocale to="/file.pdf" external>` on a German page gave `/de/file.pdf`, a 404. A URL with a blocked scheme (`javascript:`) is still an inert link.
- `href` works as `to`: `<NuxtLinkLocale href="/pricing">` gave a link to the current page.
- A link with neither is inert, with a warning in development. It linked to the current page.
