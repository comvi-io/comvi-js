---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

An app whose generated types declare no `default` namespace now gets typed translators, where `t` and `<T>` were `never` ("This expression is not callable"). A call names its namespace: `i18n.t("title", { ns: "shop" })` and the exported `<T i18nKey="title" ns="shop" />` compile when `shop` has `title`, with its params checked, and `ns` is required — a type argument (`t<"title", "shop">("title")`), an option object or a spread whose `ns` may be missing is refused, since `default` would be read at run time. `i18n.t("title")` without `ns` errs on the key with `no default namespace: pass { ns } to t(), or ns to <T>`. A hook with no namespace — `useI18n()`, `useI18n(undefined)`, Next's `getI18n()` and Nuxt's `useTranslation(event)` without `ns` — is a type error in such an app (`no default namespace: call useI18n("<namespace>")`): it would hold, load and wait for a `default` that does not exist. Call `useI18n("shop")`; its `t` reads another namespace with `t(key, { ns: "admin" })`, and its bound `<T>` takes no `ns`. `GetI18nOptions` and `UseTranslationOptions` require `ns` there too. Apps that declare `default`, and apps without generated types, are unchanged. Nothing changes at run time.
