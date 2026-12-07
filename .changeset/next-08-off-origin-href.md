---
"@comvi/next": minor
---

One rule decides every URL that `<Link>`, `useLocalizedRouter()` (`push`, `replace`, `prefetch`), `getPathname`, `redirect` and `useSwitchLocalePath` write. An explicit external URL goes as written: a string that is an absolute URL with the scheme `http:`, `https:`, `mailto:` or `tel:`, or an object with such a `protocol` and a `host` or `hostname`. Any other scheme has no URL, even written explicitly. Every other href stays on the site: its final URL is resolved as a browser resolves it, on an `http:` and on an `https:` page, and a URL that would leave the page's origin has no URL. That covers `"//evil.com"`, `"\\evil.com"`, `" //evil.com"`, `{ pathname: "https:\\evil.com" }`, `{ pathname: "http:evil.com" }`, `{ pathname: "ftp:evil.com" }`, and an object with a `host` but no `protocol`. An object whose `pathname` is not a string has no URL too. No URL means the inert link, no navigation, `""` from `getPathname` and the switch, and `no_url` from `redirect`. A development build warns once with `COMVI_OFF_ORIGIN_HREF`.

Write an external URL with its scheme: a string written `//host` has no URL.

A navigation that names its locale writes the cookie only when it goes to a page of this site on this domain (a `domains` link to another domain's page writes none): an external URL and a target that is only a query or a hash (`"#details"`, `"?tab=2"`, `{ hash: "details" }`, `{ query: { tab: 2 } }`) write none.

`redirect()` percent-encodes the non-ASCII characters of the URL it sends, for example in a path such as `/über`.
