---
"@comvi/react": minor
---

Without a provider of the hook's own copy of `@comvi/react` above it (two copies of `@comvi/react`, or no `<I18nProvider>`), production throws `Error` with the message `[@comvi/react] two copies? (no_provider)`.
