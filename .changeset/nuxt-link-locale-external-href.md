---
"@comvi/nuxt": patch
---

`<NuxtLinkLocale>` takes `external` and `href` as `<NuxtLink>` does.

- With `external`, the link is passed on as written: `<NuxtLinkLocale to="/file.pdf" external>` on a German page gave `/de/file.pdf`, a 404. If you used `external` on a link to a page of the app, build its URL with `localePath()` now. A URL the module refuses (`javascript:`, `//host`) is still an inert link.
- `href` works as `to`: `<NuxtLinkLocale href="/pricing">` gave a link to the home page (in development, to the current page).
- A link with neither is inert, with a warning in development. It gave the same wrong link.
