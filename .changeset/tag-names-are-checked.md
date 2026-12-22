---
"@comvi/core": patch
"@comvi/vue": patch
"@comvi/react": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/next": patch
"@comvi/nuxt": patch
---

With generated types, `<T>` reports a tag name the message does not have. A typo such as `<template #term>` for the tag `terms` used to compile, and the tag rendered as plain text.

- Vue and Nuxt: a slot with a wrong name is an error in `vue-tsc`.
- Svelte: a snippet or a prop with a wrong name is an error in `svelte-check`. This covers any extra prop on `<T>`, such as `class`, which `<T>` never rendered.
- All bindings: a wrong name in a `components` map written in place is an error. A map kept in a variable may name tags of other messages, as before.

Your type check may report errors in code that compiled before:

- Most name a slot, snippet, prop or `components` entry that `<T>` does not use for that message. Correct the name or remove it.
- Vue and Nuxt also type what a tag's slot receives: `{ children: string }`. Reading anything else from it is an error.
- React, Next and Solid: a wrapper that is generic over the message key can no longer pass a `components` map of its own prop type to `<T>`. Type the wrapper as `TComponent`, or take a union of keys instead of a type parameter.
- Vue and Nuxt: a function typed as `TComponent`, such as a test stub, can no longer return `null` or nothing. Return an empty string.

Nothing changes at run time, or in a project without generated types.
