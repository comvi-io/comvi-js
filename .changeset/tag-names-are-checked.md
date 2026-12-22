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

Your type check may report errors in code that compiled before. Each one names a slot, snippet, prop or `components` entry that `<T>` does not use for that message: correct the name or remove it. Nothing changes at run time, or in a project without generated types.
