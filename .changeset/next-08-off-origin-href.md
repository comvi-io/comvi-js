---
"@comvi/next": minor
---

An href without an origin that a browser reads as `//host` is a path of the app, never another site. That covers a string such as `"\\evil.com"` or `" //evil.com"` (a browser drops leading spaces and control characters, ignores tabs and newlines, and reads `\` as `/`), and an object without `protocol`, `host` or `hostname` whose `pathname` starts with `//`. `<Link>`, `useLocalizedRouter().push`/`replace`, `getPathname` and `redirect` clean it to one local path under the locale's prefix: `/de/evil.com`. An object's `slashes` without an origin is ignored. A string written `//host` is still an external URL and goes as written.

A navigation that names its locale writes the cookie based on that normalised destination. `<Link locale="de" href={{ pathname: "//catalog" }}>` goes to `/de/catalog` and records `de`.
