---
"@comvi/next": minor
---

One rule now decides every URL that `<Link>`, `useLocalizedRouter()` (`push`, `replace`, `prefetch`), `getPathname`, `redirect` and `useSwitchLocalePath` write. An explicit external URL goes as written: a string that is an absolute URL with the scheme `http:`, `https:`, `mailto:` or `tel:`, or an object with such a `protocol` and a `host` or `hostname`. Any other scheme has no URL, even written explicitly. Every other href stays on the site: its final URL is resolved as a browser resolves it, on an `http:` and on an `https:` page, and a URL that would leave the page's origin has no URL. That covers `"//evil.com"`, `"\\evil.com"`, `" //evil.com"`, `{ pathname: "https:\\evil.com" }`, `{ pathname: "http:evil.com" }`, `{ pathname: "ftp:evil.com" }`, and an object with a `host` but no `protocol`. An object whose `pathname` is not a string has no URL too, where it used to throw during render. No URL means the inert link, no navigation, `""` from `getPathname` and the switch, and `no_url` from `redirect`. A development build warns once with `COMVI_OFF_ORIGIN_HREF`.

A string written `//host` used to go as written, and `\\host` became a local path (`/de/host`): both now have no URL. Write an external URL with its scheme.

A navigation that names its locale writes the cookie based on its destination.

`redirect()` percent-encodes the non-ASCII characters of the URL it sends, so a Route Handler no longer answers 500 for a path such as `/über` or `/∕x`.
