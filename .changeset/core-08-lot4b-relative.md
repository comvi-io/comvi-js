---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
---

**BREAKING** — `formatRelativeTime(i18n, date, options?, locale?)` and `useFormat().relative(date, options?)` take a date and `now` as a member of the options (`{ now, numeric, style }`), and pick the unit; 0.7's `formatRelativeTime(i18n, value, unit)` took a signed value and a unit. `now` is not passed to Intl and does not split the formatter cache.
