---
"@comvi/next": patch
---

`@comvi/next`: a blocked scheme (`javascript:`, `vbscript:`, `data:`) is now checked in the final URL, after every normalisation. An object href with `slashes: true`, no origin, and a blocked scheme in `pathname` (`{ pathname: "javascript:…", slashes: true }`) renders the inert link. The router and `getPathname()` give it no URL, and `redirect()` throws `no_url`.
