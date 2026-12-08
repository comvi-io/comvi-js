# Comvi i18n with SolidStart

A SolidStart app that renders translated HTML on the server with [`@comvi/solid`](https://comvi.io/docs/i18n) and keeps following the locale as you navigate. It is the [SolidStart guide](https://comvi.io/docs/i18n/guides/solidstart) as an app, with four locales instead of two, and a counter, a `<T>` link and a second page to show plurals, markup and fallbacks.

## What it shows

- **Locale in the URL**: `/` is English, `/uk`, `/de` and `/ar` are the others. The layout's `matchFilters` accepts only these, so `/fr` is a 404.
- **One instance per request**: `i18nFor()` creates the request's instance on the request event, so two visitors in two languages never share one.
- **Text in the HTML**: `useI18n()` holds the response under the `<Suspense>` of `src/app.tsx` until the catalogs are in, so a reader without JavaScript and a link preview get the text, not a placeholder.
- **The handover**: `src/entry-server.tsx` writes `handover(i18n)` into a script, and the browser's instance starts from it: the same text, no mismatch, none of it fetched again.
- **`<html lang dir>`, `<title>` and alternate links**: the server entry writes the locale and an `hreflang` link per locale; each page sets a translated `<Title>` of `@solidjs/meta`.
- **Client navigation**: a link to `/uk` calls `setLocale("uk")` in the layout's effect, and `<html lang dir>` follows. Arabic turns the page right-to-left.
- **First visit to `/`**: `src/middleware.ts` redirects to the locale in the `comvi_locale` cookie, which `persist()` writes on a switch, or else to the browser's language.
- **A translated 404**: `/uk/missing` answers 404 in Ukrainian, from `src/routes/[[locale]]/[...404].tsx`.
- **ICU plurals, `<T>` markup and fallback**: the counter, the documentation link, and an English sentence where Ukrainian has no translation.
- **Typed keys**: `@comvi/vite-plugin` writes `src/types/i18n.d.ts` from the English catalogs, so `t()` rejects a key no catalog has and a call that leaves out a parameter its message uses.
- **A failed load**: a switch whose catalog cannot be loaded keeps the page in its language and offers a Try again button; so does a page whose catalog failed on the server.

## Run it

```sh
npm install
npm run dev
```

`npm run build` writes the production server, `npm start` runs it (`node .output/server/index.mjs`), and `npm run typecheck` writes the types with `comvi typegen` and runs `tsc`.

Behind a TLS proxy, write your site's address instead of `url.origin` in `src/entry-server.tsx`: the alternate links take `url.origin` from the request the server receives, its `Host` header and protocol.

## Where to look

- `src/lib/i18n.ts`: the locales, the options, `localePath()` and `i18nFor()`, the instance of this request or browser.
- `src/routes/[[locale]].tsx`: the layout of every page: the provider, the effect that follows the URL's locale, and the switcher.
- `src/entry-server.tsx`: `<html lang dir>`, the handover and the alternate links.
- `src/middleware.ts`: the first-visit redirect.

## Connect your Comvi project

The catalogs in `src/locales` load through the `loader` in `src/lib/i18n.ts`. To read them from your Comvi project instead, set `loader` to `cdn(cdnUrl)` from `@comvi/solid`.
