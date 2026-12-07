# Comvi + Next.js (App Router)

Server-rendered pages per locale with `@comvi/next`: `/en`, `/uk`, `/de` and `/ar` are prerendered,
the middleware sends `/` to the visitor's language, and the switcher navigates between them.
`/<locale>` is the whole integration on one screen, `/<locale>/features` shows every feature, and
`/<locale>/about` is a second page with its own namespace.

## What it shows

- **Parameters:** `{name}` filled in from the call, and HTML in a parameter stays text.
- **Plurals and ordinals:** ICU `plural` and `selectordinal` on one counter, with the rules of each language.
- **Select:** ICU `select` picks a whole sentence by a value.
- **Markup in a translation:** `<T>` turns `<link>…</link>` from the catalog into a real `<a>`.
- **Dates, numbers and currency:** formatted for the current locale.
- **Server and client:** every layout and page calls `getI18n.bindServerHooks({ locale })` (an
  instance per request), and then `useI18n()` works in Server Components (`Header.tsx`,
  `Footer.tsx`) as it does in Client Components (`cards/`). The first HTML is already translated.
- **Namespaces:** the `account` namespace is loaded only by the `/about` page, which hands it to its Client Components.
- **Title, description, canonical and hreflang:** each page's `generateMetadata` translates its
  title and description and adds `getAlternates()`.
- **A translated 404:** `/uk/nope` renders `[locale]/not-found.tsx` in Ukrainian: a Client
  Component that reads the layout's provider with `useI18n()` (under Cache Components on Next.js
  16, a Server Component not-found calling `getI18n()` would make every page of the segment
  partially prerendered); a path outside every locale renders `app/not-found.tsx`.
- **Fallback:** a key missing in Ukrainian shows the English text; a key missing everywhere shows its name.
- **Errors:** a catalog that fails on the server reaches the `onError` of `src/i18n/server.ts`;
  every miss in the browser reaches the client options' `onError`.
- **Right-to-left:** Arabic renders `<html dir="rtl">`.
- **Typed keys:** `withComvi({ types })` in `next.config.ts` writes `src/types/i18n.d.ts` from the English catalogs before `next build` type-checks, so `t()` rejects a key no catalog has and a call that leaves out a parameter its message uses; `npm run typecheck` checks every call.

## Run it

```bash
npm install
npm run dev
```

<!--
  `next` is pinned to `~15.5.29`: the 15.4 line no longer gets security fixes, and a fresh install
  of it carried three critical advisories. vercel/next.js#84026 reports that Next 15.5 and later do
  not start in StackBlitz WebContainers; check the StackBlitz link after every change to this pin.
  The code needs no change for a newer 15.x; Next.js 16 needs the proxy migration described below,
  and with `cacheComponents` the root 404 becomes `app/global-not-found.tsx`
  (`experimental.globalNotFound`), because `app/not-found.tsx` then fails `next build`.
-->

## Connect your Comvi project

The catalogs in `src/locales` are bundled with the app. To load them from your Comvi project's CDN
instead, set its CDN URL at build time. The local files stay as the fallback when the CDN cannot
be reached.

```bash
NEXT_PUBLIC_COMVI_CDN_URL="<your project's CDN URL>" npm run build
```

## Your site's address

Set `NEXT_PUBLIC_SITE_URL` to your site's address (`https://example.com`) at build time: the
canonical and hreflang links are joined to it, and `http://localhost:3000` is used without it.

## Where to look

- `src/i18n/server.ts`: the server helper, its loader and `onError`; `src/i18n/client.tsx`: the browser options;
  `src/app/[locale]/layout.tsx`: the binding, the site address (`metadataBase`) and the handover of
  each request's catalogs.
- `src/i18n/routing.ts` and `src/middleware.ts`: the locale in the URL. On Next.js 16 the file is
  `src/proxy.ts` and imports from `@comvi/next/proxy`; this example is on Next.js 15.
- `src/app/[locale]/cards/`: one client component per feature card.
