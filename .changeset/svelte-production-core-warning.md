---
"@comvi/svelte": patch
---

In development, when a server render runs on the production build of `@comvi/core`, `useI18n()` warns once: the core's reports and checks are off on the server, and the warning names the fix, `ssr: { noExternal: [/^@comvi\//] }` in `vite.config` or, on Vite 6 or later, the `comviTypes()` plugin. Production builds do not include the check.
