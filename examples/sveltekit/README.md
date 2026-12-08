# Comvi i18n with SvelteKit

A SvelteKit app that renders translated HTML on the server with [`@comvi/svelte`](https://comvi.io/docs/i18n) and keeps following the locale as you navigate. It is the [SvelteKit guide](https://comvi.io/docs/i18n/guides/sveltekit) as an app, with four locales instead of two, `@sveltejs/adapter-node` instead of `adapter-auto`, and a counter, a `<T>` link and a second page to show plurals, markup and fallbacks.

## What it shows

- **Locale in the URL**: `/` is English, `/uk`, `/de` and `/ar` are the others. `[[locale=locale]]` with the matcher in `src/params.ts` accepts only these, so `/fr` is a 404.
- **One instance per request**: the root layout's server `load` creates the request's instance and returns `handover()`, plain data, so two visitors in two languages never share one.
- **`<html lang dir>` and `<title>` in the HTML**: `src/hooks.server.ts` writes the locale into `%lang%` and `%dir%` of `src/app.html`, and each page sets a translated `<title>`.
- **No flash on hydration**: the browser's instance starts from that data, so the first paint is already translated.
- **Client navigation**: a link to `/uk` hands the new data to the same instance with `applyHandover()`, and `<html lang dir>` follows. Arabic turns the page right-to-left.
- **Language switcher and alternate links**: `src/lib/Switcher.svelte` links each locale to the same page and keeps the query; the server HTML carries an `hreflang` link per locale.
- **First visit to `/`**: the hook redirects to the locale in the `comvi_locale` cookie, which `persist()` writes on a switch, or else to the browser's language.
- **A translated 404**: `/uk/missing` answers 404 in Ukrainian, from `src/routes/+error.svelte`.
- **ICU plurals, `<T>` markup and fallback**: the counter, the documentation link, and an English sentence where Ukrainian has no translation.
- **Typed keys**: `@comvi/vite-plugin` writes `src/types/i18n.d.ts` from the English catalogs, so `t()` rejects a key no catalog has and a call that leaves out a parameter its message uses.
- **A failed load**: a switch whose catalog cannot be loaded keeps the page in its language and offers a Try again button; so does a page whose catalog failed on the server (`src/lib/LoadError.svelte`).

## Run it

```sh
npm install
npm run dev
```

`npm run build` writes the production server, `npm start` runs it (`node build`), and `npm run typecheck` writes the types with `comvi typegen` and runs `svelte-check`.

Behind a TLS proxy, start the server with `ORIGIN` set to your site's address (`ORIGIN=https://example.com node build`): without it, `adapter-node` builds the alternate links from the request's `Host` header and protocol.

## Where to look

- `src/lib/locales.ts` and `src/lib/i18n.ts`: the locales, `localePath()` and the options both instances share.
- `src/params.ts`: the `locale` matcher.
- `src/routes/+layout.server.ts`: the request's instance and the data it hands over.
- `src/routes/+layout.svelte`: the browser's instance, built once, and the `$effect.pre` that switches it on every navigation.
- `src/hooks.server.ts`: the first-visit redirect and `<html lang dir>`.

## Connect your Comvi project

The catalogs in `src/locales` load through the `loader` in `src/lib/i18n.ts`. To read them from your Comvi project instead, set `loader` to `cdn(cdnUrl)` from `@comvi/svelte`.
