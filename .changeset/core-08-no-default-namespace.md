---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
---

A project whose generated types declare no `default` namespace now gets a typed `t` and `<T>` from `useI18n()` and a typed `i18n.t()`, where both were `never` ("This expression is not callable"). With no namespace a bare key could mean, a call names one: `t("title", { ns: "shop" })` and `<T i18nKey="title" ns="shop" />` compile when `shop` has `title`, with its params checked. `t("title")` without `ns` is a type error on the key, and the message says what to do (`no default namespace: pass { ns } to t(), or ns to <T>`). `useI18n("shop")` and projects that declare `default` are unchanged. At run time, the `<T>` of `useI18n()` now reads the namespace of its `ns` prop (before, it always read `default`); the `<T>` of `useI18n("shop")` still reads `shop` whatever its props say. `@comvi/core` exports the two signatures, `NsTranslateFn` and `NsTComponentFor`.
