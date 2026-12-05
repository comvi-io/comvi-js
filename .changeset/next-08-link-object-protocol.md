---
"@comvi/next": patch
---

`<Link>` with an object href whose `protocol` is not `http` or `https` (`{ protocol: "javascript:", … }`, `data`, `mailto`, with or without the colon) renders the inert link, as `getPathname` gives it no URL; an `https` object with an empty `pathname` is a live external link.
