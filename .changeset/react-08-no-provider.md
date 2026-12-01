---
"@comvi/react": minor
---

Production throws `[@comvi/react] two copies? (no_provider)` for a hook with no provider of its own copy above (two copies of `@comvi/react`, or no `<I18nProvider>`), instead of React's `TypeError: c is not iterable`.
