---
"@comvi/next": minor
---

**BREAKING** — `@comvi/next`: `<CanonicalPath />` is removed from `@comvi/next/navigation/extras`. The routed `<I18nProvider>` now keeps the public URL in the address bar by itself: after a client navigation lands on a locale's prefixed URL that the mode serves without the prefix (`/en/about` under `as-needed`), the address bar shows `/about`, query and hash kept, with no extra history entry. A switch back to a page the tab has already shown no longer leaves `/en/about` in the address bar, and an app renders nothing for it; delete `<CanonicalPath />` and its import from the `[locale]` layout. Under `always` and `prefix-and-default`, and on a domain whose mode keeps the prefix, the prefixed URL stays, as before. The switch itself is unchanged: its link goes to the prefixed URL, and the browser writes the cookie before it navigates. A page-view tracker that reads the history can still see `/en/about`, which Next.js pushes before the provider replaces it.
