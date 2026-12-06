---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/core": patch
---

One package per framework: an app installs its binding alone and imports from its root, and `useFormat()` from its `/format` entry. `@comvi/react`, `@comvi/vue`, `@comvi/solid` and `@comvi/svelte` re-export `cdn`, `api`, `createCatalogStore`, `detect`, `persist`, `devtools`, `negotiate` and the seven formatters (`formatNumber`, `formatCurrency`, `formatDate`, `formatDateRange`, `formatRelativeTime`, `formatList`, `displayName`), with `OnError`, `CatalogInput` and the option types of those functions; every root also re-exports `handover()` and its `Handover` type, and `@comvi/svelte` exports its own `applyHandover()`. They are the core's own functions, not copies, and an app that does not import one carries none of its code. `formatList` spells out its options type, so a root that re-exports it needs no ES2021 `lib` in an app that type-checks its libraries. In a development build, a `@comvi/react` hook under the provider of a second copy of the package says that two copies are loaded, instead of that no provider is above it. `@comvi/react/internal` is a seam for `@comvi/next`, not for apps (no semver guarantee).
