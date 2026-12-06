---
"@comvi/next": patch
---

`@comvi/next`: the final URL, after every normalisation, is checked again by the href rule. An object href with `slashes: true`, no origin, and a scheme in `pathname` (`{ pathname: "javascript:…", slashes: true }`) renders the inert link. The router and `getPathname()` give it no URL, and `redirect()` throws `no_url`.
