---
"@comvi/next": minor
---

`useI18n()`, `useLocale()` and `<T>` work in a Server Component, with the same arguments and props as in a Client Component. They read the locale and catalogs of the `getI18n({ locale })` call of the page or layout that renders the component, so a component file without `"use client"` renders the same text as a Server Component and as a Client Component. On the server `isLoading` and `isFetching` are `false`, `setLocale()` throws, and they read only the namespaces a `getI18n()` call of the request loaded: any other namespace throws a message that says to load it with `getI18n({ locale, ns })`, in an async component and in one that is not. With no `getI18n()` call before the component, or when the calls of one request name two locales or come from two `createGetI18n()` helpers, the server hooks throw a message that names the fix. `useFormat()` and the routing hooks stay client-only.
