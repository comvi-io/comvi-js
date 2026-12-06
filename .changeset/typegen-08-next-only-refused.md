---
"@comvi/next": patch
"@comvi/cli": patch
"@comvi/vite-plugin": patch
---

Generated types augment `@comvi/next` in an app that declares only `@comvi/next` (the one-package install): its root declares both builds and re-exports core's catalog interface, so the server `getI18n().t`, the client `useI18n().t` and `<T>` reject an unknown key, `skipLibCheck: false` included. `withComvi({ types })`, `comvi typegen` and `comviTypes()` choose it after `@comvi/core` and the other bindings, so an app that also declares `@comvi/react` or `@comvi/core` is unchanged. An app that declares no Comvi package and sets no `augment` is refused with the list of packages to declare; `augment` names the module explicitly.
