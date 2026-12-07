---
"@comvi/cli": patch
---

`comvi check` reports a translation that writes a source plural as a plain parameter (en `{count, plural, one {# item} other {# items}}`, pl `{count} elementów`): every category the locale has except `other` is a `missing-category` warning, so `--strict` fails on it. It passed with no finding, since the parameter names still matched.
