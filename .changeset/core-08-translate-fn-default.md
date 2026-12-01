---
"@comvi/core": minor
---

`TranslateFn<NS>`, the exported type of a typed `t()`, is now the type of the instance's own `i18n.t` when given no second argument: a rich key returns `string | RichParts` and its tag handler gets the list of parts, in every app, whatever binding it imports. Before, its default typed a rich key as `string`, and with a binding imported its handler took the binding's node (`ReactNode` in React) though `i18n.t` passes the parts. What stops compiling: a value typed `TranslateFn<NS>` whose rich-key result is used as a `string`; pass the binding's node type as the second argument for a binding's `t` (`TranslateFn<NS, ReactElement>`). Nothing changes at run time.
