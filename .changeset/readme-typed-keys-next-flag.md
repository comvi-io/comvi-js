---
"@comvi/react": patch
"@comvi/vue": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/vite-plugin": patch
"@comvi/next": patch
---

README fixes, no code change. The React, Vue, Solid, Svelte and Vite plugin READMEs say that a `build` script that type-checks before Vite runs reads the types before `src/types/i18n.d.ts` exists on a fresh checkout, so `t()` accepts any key: commit the generated file, or run `comvi typegen` before the type check. The Next README names `experimental.optimisticRouting: false` as the way to remove the prefetch 404s logged after a switch to the default locale under `as-needed` and `prefix-and-default`.
