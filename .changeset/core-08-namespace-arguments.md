---
"@comvi/core": minor
"@comvi/vue": minor
"@comvi/next": minor
---

In an app with generated types, a misspelt namespace is now a type error in the four places that still took any name: the `namespaces` option of `createI18n()` (and of Vue's `createI18n()` and Next's `createGetI18n()`), `i18n.load("acount")`, `i18n.add(locale, messages, "acount")` and `i18n.has(key, { ns: "acount" })`. The message lists the declared names. A name held in a `string` (from a URL or a route param) is still accepted there without a cast, since these calls type nothing by it. After a misspelt `i18n.ns("acount")`, the returned `t` is callable and checks keys, so the typo is reported once, on the name. An app without generated types is unchanged, and nothing changes at run time. `@comvi/core` exports the type of such an argument, `NsName<NS>`.
