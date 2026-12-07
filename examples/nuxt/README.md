# Comvi i18n with Nuxt

A small Nuxt 4 app that translates every string with [`@comvi/nuxt`](https://comvi.io/docs/i18n), rendered on the server and hydrated in the browser.

## What it shows

- **Locale in the URL**: `/en`, `/uk`, `/de` and right-to-left `/ar`, with a switcher that navigates between them.
- **Head tags**: `useLocaleHead()` in `src/app.vue` adds the canonical and one hreflang link per locale, the module writes `<html lang dir>`, and every page has a translated `<title>`.
- **Parameters**: `t("greeting.hello", { name })`. Type `<b>Grace</b>` into the field: it stays text.
- **ICU plurals, ordinals and select**: one counter, rendered with each language's own rules.
- **Markup inside a translation**: `<T>` maps `<link>` in the catalog to a real `<a>`.
- **Dates, numbers and currency** formatted for the active locale.
- **Lazy loading**: each catalog is fetched the first time its locale is used, and the `account` namespace only on the About page.
- **Fallback**: a key missing in Ukrainian shows the English text; a missing parameter stays visible.
- **Typed keys**: `comvi.types` in `nuxt.config.ts` writes the declaration from the English catalogs before `nuxt dev`, `nuxt typecheck` and `nuxt build`, so `t()` rejects a key no catalog has and a call that leaves out a parameter its message uses.
- **A failed load**: when the `account` namespace cannot be loaded on a client navigation, the About page offers a Try again button, which asks the loader again.

## Run it

```sh
npm install
npm run dev
```

The start page at `/` is the whole integration: a header, a translated line and the switcher. `/features` shows every feature as a card. The source to read first is `src/comvi.i18n.ts` (the i18n setup) and `nuxt.config.ts` (locales and routing). Each feature card is one component under `src/components/`.

## Your site's address

Set `NUXT_PUBLIC_SITE_URL` to your site's address (`https://example.com`): the canonical and
hreflang links that `useLocaleHead()` writes are joined to it, and `http://localhost:3000` is used
without it.

## Connect your own Comvi project

The app reads its catalogs from `src/locales` by default. To load the translations published from your Comvi project instead, set your project's CDN URL:

```sh
NUXT_PUBLIC_COMVI_CDN_URL=https://cdn.comvi.io/<project-token> npm run dev
```

The bundled catalogs stay as the fallback if the CDN cannot be reached.
