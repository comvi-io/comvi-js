---
"@comvi/next": minor
---

**BREAKING** — `createGetI18n` takes no `now` (a type error, and a `TypeError` that names the reason): it runs once per server, so a clock given there would be every request's; a server-rendered relative time is the request's time. `NextNavigateOptions` and `NextPrefetchOptions` are no longer root exports: a wrapper of the router types its options with `LocalizedNavigateOptions` / `LocalizedPrefetchOptions`. `use: [domains()]` without `domains` data is a configuration error (`use_unused`). The documented middleware matcher is `"/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"`: a page whose first segment only starts with `api`, `_next` or `_vercel` (`/apiary`, `/api-docs`) reaches the middleware. An unreadable locale cookie (`%`, a cut percent-encoding) is no cookie in the browser too. A client navigation records the locale against the page it actually leaves, and a switch from a page with `<LocaleParams>` to its translated URL in another locale records it.
