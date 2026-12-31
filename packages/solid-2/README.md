# @comvi/solid-2

The Solid 2 binding of Comvi. Private, not published. The API is the one of
[`@comvi/solid`](https://github.com/comvi-io/comvi-js/tree/main/packages/solid#readme), which is for Solid 1.

## Generated types

The type generator does not know this package, so name it. In the CLI config or in the options of
`@comvi/vite-plugin`, set `augment` to `"@comvi/solid-2"`. Without it the generator stops with
"declares none", or augments another Comvi package the app declares.

## Server rendering

- Make an instance per request and set its locale before the render. A stream cannot change the
  language of what it has already rendered: after a `setLocale()` during the render the page is
  mixed. Development warns about it.
- `useI18n(ns)` starts the load of `ns`. Reading `t()`, `<T>`, `has()` or a flag suspends the
  nearest `<Loading>` until it lands. Read them in the JSX.
- With the reads in the JSX, a stream sends nothing until the namespaces of the `useI18n()` and
  `<T>` of its first pass have landed, whether the provider is above or below `<Loading>`, and
  sibling components start their loads together. A namespace named only in the options of `t()` or
  `has()` does not hold the stream: the fallback may go first.
- A read in a component's body suspends that body: nothing after it starts, and with the provider
  above `<Loading>` the stream sends the fallback first and the text later. Solid does the same
  with its own `deferStream` memo read in a body.
- `renderToString()` waits for nothing. Load the namespaces before it: with one still loading it
  renders the `<Loading>` fallback, and throws when there is none.
- A stream waits as long as the loader does. Give a loader of your own a timeout.
- The exported `<T ns="shop">` loads nothing. When it renders before any component that calls
  `useI18n("shop")`, the server sends its key and the browser keeps that text. Call
  `useI18n("shop")` in a component above both, or list the namespace in the `namespaces` option.
