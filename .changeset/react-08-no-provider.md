---
"@comvi/react": minor
---

Without a provider of the same copy of `@comvi/react` above them (two copies of `@comvi/react`, or no `<I18nProvider>`), production `useI18n()`, `<T>` and `useFormat()` throw `Error` with the message `[@comvi/react] two copies? (no_provider)`.
