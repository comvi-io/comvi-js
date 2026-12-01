---
"@comvi/next": minor
---

Localized pathnames with parameters. A `pathnames` key is the page's folder under `src/app/[locale]` (`[slug]`, `[...path]` and `[[...path]]` included) and each value is the page's path in a locale; a value keeps the key's shape and renames literal segments only (`"/blog/[slug]": { de: "/artikel/[slug]" }`).

- The middleware rewrites `/de/artikel/hello` to the page and redirects `/de/blog/hello` to `/de/artikel/hello` in one step, also when a static page owns the canonical path (`/de/neu/sale` → `/de/rabatt` for `/news/sale` beside `/news/[id]`), and when a custom `detectLocale` answers another locale than the prefix (`/de/artikel/x` → `/fr/article/x`). Under `localePrefix: "never"` another locale's path, prefixed or not, is one redirect to the current locale's.
- `<Link>`, `useLocalizedRouter()`, `getPathname()` and `getAlternates()` localize `/blog/hello` to `/de/artikel/hello`; `usePathname()` returns `/blog/hello` there. `getPathname()` keeps an href's query and hash and returns an external href unchanged; `getAlternates()` drops the query and the hash and reads a slug of one page as that page. A `[param]` href with `params` throws "not available yet".
- A map that would give one URL two pages is a configuration error naming both entries: `segment`, `optional_not_last`, `shape`, `dot_segment`, `overlap`, `optional_shadow`, `key_chars` (a key's literal segments are folder names: `A–Z a–z 0–9 . _ ~ -`), and under `"never"` `unprefixed_overlap` and `unprefixed_shadow`. `defineRouting` on the server checks in every build, so `next build` fails on a bad map.
