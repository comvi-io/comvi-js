<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/next</h1>

<p align="center">i18n for the Next.js App Router with type-checked translation keys, the locale in the URL, and plurals for every language.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/next"><img src="https://img.shields.io/npm/v/@comvi/next?color=blue" alt="npm"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/next">Next.js guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/next">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/next">GitHub</a>
</p>

## Why use it

- **A typo in a translation key does not compile.** With `types` on, TypeScript checks every key,
  and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  t("greting", { name: "Alice" })
  error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
  ```

- **The locale is in the URL.** A language switcher takes the visitor from `/about` to `/uk/about`
  and back ([Switch the locale](#switch-the-locale-and-stay-on-the-page)), and the paths
  themselves can be translated.
- **A sentence with a link stays one sentence**, in a Server Component and a Client Component
  alike ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **Plurals follow each language's rules.** You pass a number and get "3 items", "3 товари" or
  "5 товарів" ([Plurals](#plurals)).

It works on its own, from JSON files in your repository: no account and no service is needed.

## Install

```bash
npm install @comvi/next
# Peers: next ^15.5.29 || ^16.4.5, react ^19
# Node 22 or newer
```

## Quick start

This quick start is for Next.js 16. On Next.js 15, leave out `cacheComponents` and `partialPrefetching` in `next.config.ts` and the `--cache-components` flag in the command below: Next 15.5 warns that the two config keys are unrecognized and ignores them.

Start from a new Next.js app and remove its root layout and home page. The new ones go under
`src/app/[locale]`:

```bash title="Terminal"
npx create-next-app@latest my-app --ts --app --src-dir --cache-components
cd my-app
npm install @comvi/next
rm src/app/layout.tsx src/app/page.tsx
```

List the locales, the languages of the app, in `src/i18n/routing.ts`:

```ts title="src/i18n/routing.ts" check=group=next-1
import { defineRouting } from "@comvi/next";

export const routing = defineRouting({ locales: ["en", "uk"], defaultLocale: "en" });
```

Give each locale one JSON file with its messages. Such a file is called a _catalog_:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="src/locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

Create `getI18n()` in `src/i18n/server.ts`, with the catalogs imported. `timeZone` is required: the
zone for dates.

```ts title="src/i18n/server.ts" check=group=next-1
import { createGetI18n } from "@comvi/next";
import { routing } from "./routing";
import en from "../locales/en.json";
import uk from "../locales/uk.json";

export const getI18n = createGetI18n({ ...routing, timeZone: "UTC", messages: { en, uk } });
```

Replace `next.config.ts` with this one, which wraps the config in `withComvi()` to hand the
routing to the browser. The two options in it are the scaffold's own:

```ts title="next.config.ts" check=group=next-1
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({ cacheComponents: true, partialPrefetching: true });
```

The layout of every locale, `src/app/[locale]/layout.tsx`, hands the messages to Client
Components. `getI18n.bindServerHooks({ locale })` loads them: call it at the top of every layout
and page, with the locale from the URL.

```tsx title="src/app/[locale]/layout.tsx" check=group=next-1
import { I18nProvider } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function Layout(props: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  const { i18n, dir } = await getI18n.bindServerHooks({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <I18nProvider i18n={i18n} routing={routing}>
          {props.children}
        </I18nProvider>
      </body>
    </html>
  );
}
```

The home page, `src/app/[locale]/page.tsx`:

```tsx title="src/app/[locale]/page.tsx" check=group=next-1
import { getI18n } from "@/i18n/server";

export default async function Home(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const { t } = await getI18n.bindServerHooks({ locale });
  return <h1>{t("greeting", { name: "Alice" })}</h1>;
}
```

The proxy, `src/proxy.ts`, reads the locale from the URL of each request. Its `matcher` leaves
files, `/api` and Next's own paths alone:

```ts title="src/proxy.ts" check=group=next-1
import { createMiddleware } from "@comvi/next/proxy";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = { matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"] };
```

On Next.js 15 this file is `src/middleware.ts`, importing from `@comvi/next/middleware`.

Run `npm run dev` and open `http://localhost:3000`. On a visit with no saved locale cookie, a
browser set to English shows "Hello, Alice!", and a browser set to Ukrainian is sent to `/uk`,
which reads "Привіт, Alice!". English is the default locale, so its URLs have no prefix.

A larger app is in
[examples/next](https://github.com/comvi-io/comvi-js/tree/main/examples/next).

## Catch a wrong key before the app runs

Pass `types` to `withComvi()` in `next.config.ts`:

```ts title="next.config.ts" check=group=next-typed
import { withComvi } from "@comvi/next/plugin";

export default withComvi({ types: { from: "./src/locales", sourceLocale: "en" } })({
  cacheComponents: true,
  partialPrefetching: true,
});
```

`next dev` and `next build` now write `src/types/i18n.d.ts`. For the catalogs above it
contains:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=next-typed
import '@comvi/next';

declare module '@comvi/next' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

Now a key that is not in the catalog is a type error. Here the key is misspelt on purpose,
`greting` for `greeting`:

```tsx title="src/app/[locale]/Greeting.tsx" check=group=next-typed check=expect-error=TS2345
import { useI18n } from "@comvi/next";

export function Greeting() {
  const { t } = useI18n();
  // A typo on purpose: "greting". The catalog has "greeting".
  return <h1>{t("greting", { name: "Alice" })}</h1>;
}
```

Your editor underlines it, and `next build` reports it until you correct the key:

```text
./src/app/[locale]/Greeting.tsx:6:17
Type error: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

A call that leaves out `name` is an error too.

## Switch the locale and stay on the page

A second page needs its own message. Add `about` to each catalog, next to `greeting`:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us"
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас"
}
```

Then the page that shows it, `src/app/[locale]/about/page.tsx`:

```tsx title="src/app/[locale]/about/page.tsx" check=group=next-1
import { getI18n } from "@/i18n/server";

export default async function About(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const { t } = await getI18n.bindServerHooks({ locale });
  return <h1>{t("about")}</h1>;
}
```

`useSwitchLocalePath()` gives the URL of the page on screen in another locale:

```tsx title="src/app/[locale]/LocaleSwitcher.tsx" check=group=next-1
"use client";
import { Link, useSwitchLocalePath } from "@comvi/next/navigation";

export function LocaleSwitcher() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <nav>
      <Link href={switchLocalePath("en")} locale="en">
        English
      </Link>
      <Link href={switchLocalePath("uk")} locale="uk">
        Українська
      </Link>
    </nav>
  );
}
```

In `src/app/[locale]/layout.tsx`, import `LocaleSwitcher` from `./LocaleSwitcher` and put
`<LocaleSwitcher />` above `{props.children}`. On `/about` the links are `/about` and
`/uk/about`. Click "Українська" and the page reads "Про нас" at `/uk/about`. There the English
link is `/en/about`: click it, and the page reads "About us" at `/about` again. A cookie
remembers the choice.

On Next.js 16.4 and 16.5, under `as-needed` and `prefix-and-default`, a production build can log
404s for prefetch requests of an unprefixed link after a switch to the default locale. Under
`as-needed`, that is the switch from `/uk/about` to `/about`; under `prefix-and-default`, a named
switch stays at `/en/about`. Navigation still works. The cause is Next's `experimental.optimisticRouting`, which is
on by default. Add `experimental: { optimisticRouting: false }` to your existing config to remove
the errors; with `types` on, it reads:

```ts title="next.config.ts" check=group=next-optimistic
import { withComvi } from "@comvi/next/plugin";

export default withComvi({ types: { from: "./src/locales", sourceLocale: "en" } })({
  cacheComponents: true,
  partialPrefetching: true,
  experimental: { optimisticRouting: false },
});
```

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark its parts with tags. Add a `terms` message to each
catalog:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us",
  "terms": "Read the <link>terms</link> <b>in full</b>."
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>."
}
```

The `<T>` component renders such a message. A prop with the tag's name renders that tag, and
`components` maps a tag to an element:

```tsx title="src/app/[locale]/Terms.tsx" check=group=next-1
import { T } from "@comvi/next";

export function Terms() {
  return (
    <p>
      <T
        i18nKey="terms"
        link={(chunks) => <a href="/terms">{chunks}</a>}
        components={{ b: "strong" }}
      />
    </p>
  );
}
```

In `src/app/[locale]/page.tsx`, import `Terms` from `./Terms` and return
`<><h1>{t("greeting", { name: "Alice" })}</h1><Terms /></>`. It renders:

```html
<p>Read the <a href="/terms">terms</a> <strong>in full</strong>.</p>
```

With generated types, a prop that is neither a param nor a tag of the message is a type error, and
so is an entry of an inline `components` map that names no tag of it. A tag you leave out is an
error too when there is no `components`; with `components` it is not checked and renders as its
text.

`Terms` has no `"use client"`: here it renders on the server, and inside a Client Component the
same code renders in the browser.

## Plurals

A message can choose its wording by a number. Add one more message, `cart`, to each catalog:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us",
  "terms": "Read the <link>terms</link> <b>in full</b>.",
  "cart": "{count, plural, one {# item} other {# items}}"
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>.",
  "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}"
}
```

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the
number. English has two forms, Ukrainian four. In `src/app/[locale]/page.tsx`,
`{t("cart", { count })}` renders, for each count:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

`select`, ordinals and exact values such as `=0` are in
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization).

## When the app grows

| You want to                                                   | You use                                                                                           | Guide                                                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Translate the URLs too, `/uk/pro-nas` in place of `/uk/about` | the `pathnames` option                                                                            | [Localized pathnames](https://comvi.io/docs/i18n/guides/next-routing#localized-pathnames)                                   |
| Serve each language on its own domain                         | the `domains` option                                                                              | [Domains](https://comvi.io/docs/i18n/guides/next-routing#domains)                                                           |
| Open the site in the visitor's language                       | the `localeDetection` option                                                                      | [Choose where the locale comes from](https://comvi.io/docs/i18n/guides/next-routing#choose-where-the-locale-comes-from)     |
| Help search engines find each language of a page              | `getAlternates()`                                                                                 | [Canonical and hreflang](https://comvi.io/docs/i18n/guides/next-routing#canonical-and-hreflang)                             |
| Show a translated "page not found"                            | `global-not-found.tsx`                                                                            | [Not-found pages](https://comvi.io/docs/i18n/guides/next-server-client#not-found-pages)                                     |
| Load the translations from a CDN or from Comvi                | `cdn()`                                                                                           | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations)                                              |
| Translate in a Route Handler or a Server Action               | `getI18n()`                                                                                       | [Route Handlers and Server Actions](https://comvi.io/docs/i18n/guides/next-server-client#route-handlers-and-server-actions) |
| Format numbers, money and dates for the language on screen    | `useFormat()` in a Client Component; `formatDate(i18n, …)` and the other formatters on the server | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)                                                 |

## Read next

[API reference](https://comvi.io/docs/i18n/api/next) ·
[Limitations](https://comvi.io/docs/i18n/limitations#react-and-nextjs) ·
[Coming from 0.7](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md)

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
