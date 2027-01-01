---
"@comvi/nuxt": patch
---

`<NuxtLinkLocale>` takes `external` and `href` as `<NuxtLink>` does.

- With `external`, a path is passed on as written: `<NuxtLinkLocale to="/file.pdf" external>` on a German page gave `/de/file.pdf`, a 404. If you used `external` with the path of a page of the app, build its URL with `localePath()` now. An `external` link never gets `app.baseURL`: with a base, write it in front of a URL that starts with `/`, and leave the others as they are (`""` is no URL, and with `domains` it can be another domain's full URL). A route by its name and a link with `locale` still get the locale. A URL the module refuses (`javascript:`, `//host`) is still an inert link.
- `href` works as `to`: `<NuxtLinkLocale href="/pricing">` gave a link to the home page (in development, to the current page).
- A link with neither is inert, with a warning in development. It gave the same wrong link.
