# @comvi/solid-2

The Solid 2 binding of Comvi. Private, not published. The API is the one of
[`@comvi/solid`](../solid/README.md), which is for Solid 1.

## Generated types

The type generator does not know this package, so name it. In the CLI config or in the options of
`@comvi/vite-plugin`, set `augment` to `"@comvi/solid-2"`. Without it the generator stops with
"declares none", or augments another Comvi package the app declares.

## Server rendering

- `useI18n(ns)` starts the load of `ns`. Reading `t()`, `<T>`, `has()` or a flag suspends the
  nearest `<Loading>` until it lands. Read them in the JSX.
- With the reads in the JSX, a stream sends nothing until the namespaces of its first pass have
  landed, whether the provider is above or below `<Loading>`, and sibling components start their
  loads together.
- A read in a component's body suspends that body: nothing after it starts, and with the provider
  above `<Loading>` the stream sends the fallback first and the text later. Solid does the same
  with its own `deferStream` memo read in a body.
- The exported `<T ns="shop">` loads nothing. When it renders before any component that calls
  `useI18n("shop")`, the server sends its key and the browser keeps that text. Call
  `useI18n("shop")` in a component above both, or list the namespace in the `namespaces` option.
