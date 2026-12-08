---
"@comvi/next": patch
---

`withComvi()` evaluates the routing file in an app with TypeScript 7 installed. It compiled the file with the app's `typescript` package, and TypeScript 7's package has no JavaScript compiler, so `next build` and `next dev` stopped with `cannot evaluate src/i18n/routing.ts`. The file is now compiled with the compiler Next itself compiles `next.config.ts` with, so the app's TypeScript version does not matter, and an app without the `typescript` package works too. The routing file accepts an import of a type without the `type` keyword, `enum`, `satisfies`, `.tsx` files and a CommonJS `.cts` routing file, as before. A decorator, and an import of JSON with `with { type: "json" }`, do not compile yet.

When the routing file does not evaluate, the error now gives the cause first: the error's own message (for a syntax error, the line and the column), not only stack frames. When a package cannot be found, the error says what to do if its name is a tsconfig path alias such as `@/config`, and otherwise to install it. A JavaScript routing file whose local imports are all JavaScript does not load Next's compiler at all.
