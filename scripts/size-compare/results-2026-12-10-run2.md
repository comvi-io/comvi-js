<!-- node v24.22.1 | esbuild 0.28.2 | darwin arm64 | load 3.15 5.89 7.55 | measured 2026-12-10 -->

node v24.22.1, esbuild 0.28.2, gzip level 9, measured 2026-12-10.

| Group | Bundle | min B | min+gz B | Packages in the bundle |
|---|---|---:|---:|---|
| core | @comvi/core (ICU in the base), {name} message | 11,136 | 5,402 | @comvi/core@0.8.0-rc.4 |
| core | i18next | 50,989 | 16,451 | i18next@27.2.11 |
| core+icu | @comvi/core, ICU plural text | 11,156 | 5,412 | @comvi/core@0.8.0-rc.4 |
| core+icu | i18next + i18next-icu | 93,445 | 29,313 | i18next@27.2.11, @formatjs/fast-memoize@3.1.8, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1, i18next-icu@2.7.1 |
| core+icu | i18next, same plural text, no i18next-icu | 51,007 | 16,456 | i18next@27.2.11 |
| core+icu | intl-messageformat alone | 33,972 | 10,066 | @formatjs/fast-memoize@3.1.8, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1 |
| core+icu | use-intl/core (react external: its shared chunk imports cloneElement and isValidElement from react) | 39,250 | 11,832 | @formatjs/fast-memoize@3.1.8, use-intl@4.15.1, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1 |
| react | @comvi/react, ICU plural text | 12,736 | 6,190 | @comvi/core@0.8.0-rc.4, @comvi/react@0.8.0-rc.4 |
| react | i18next + react-i18next | 56,389 | 18,756 | i18next@27.2.11, html-parse-stringify@4.0.1, react-i18next@18.0.3 |
| react | use-intl (react) | 40,127 | 12,124 | @formatjs/fast-memoize@3.1.8, use-intl@4.15.1, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1 |
| react+icu+loader | @comvi/react + cdn() (root), ICU plural | 13,860 | 6,697 | @comvi/core@0.8.0-rc.4, @comvi/react@0.8.0-rc.4 |
| react+icu+loader | i18next + react-i18next + icu + http-backend | 106,263 | 34,387 | i18next@27.2.11, @formatjs/fast-memoize@3.1.8, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1, i18next-icu@2.7.1, i18next-http-backend@4.1.2, html-parse-stringify@4.0.1, react-i18next@18.0.3 |
| vue | @comvi/vue, ICU plural text | 12,963 | 6,300 | @comvi/core@0.8.0-rc.4, @comvi/vue@0.8.0-rc.4 |
| vue | vue-i18n (lean flags, runtime compiler kept) | 57,564 | 20,561 | @intlify/shared@11.4.25, @intlify/message-compiler@11.4.25, @intlify/core-base@11.4.25, @vue/devtools-api@6.6.4, vue-i18n@11.4.25 |
| vue | vue-i18n (lean flags, precompiled message function, compiler dropped) | 40,955 | 15,569 | @intlify/shared@11.4.25, @intlify/message-compiler@11.4.25, @intlify/core-base@11.4.25, @vue/devtools-api@6.6.4, vue-i18n@11.4.25 |
| svelte | @comvi/svelte, ICU plural text | 15,542 | 7,254 | @comvi/core@0.8.0-rc.4, esm-env@1.2.2, @comvi/svelte@0.8.0-rc.4 |
| svelte | svelte-i18n | 50,895 | 15,296 | deepmerge@4.3.1, tslib@2.8.1, @formatjs/fast-memoize@2.2.7, @formatjs/icu-messageformat-parser@2.11.4, @formatjs/icu-skeleton-parser@1.8.16, intl-messageformat@10.7.18, svelte-i18n@4.0.1 |
| next-client | @comvi/next client graph (boundary + I18nClientOptions + useI18n), renders an ICU plural | 15,573 | 7,396 | @comvi/next@0.8.0-rc.4, @comvi/core@0.8.0-rc.4, @comvi/react@0.8.0-rc.4 |
| next-client | next-intl client (NextIntlClientProvider + useTranslations), renders the same ICU plural | 42,949 | 13,184 | @formatjs/fast-memoize@3.1.8, use-intl@4.15.1, @formatjs/icu-skeleton-parser@2.1.13, @formatjs/icu-messageformat-parser@3.5.23, intl-messageformat@12.2.1, next-intl@4.16.3 |
| comvi-only | @comvi/next server, createGetI18n + handover (fw-next-server-default-loader) | 13,812 | 6,638 | @comvi/next@0.8.0-rc.4, @comvi/core@0.8.0-rc.4, @comvi/react@0.8.0-rc.4, server-only@0.0.1 |
| comvi-only | @comvi/next/middleware (fw-next-middleware-edge) | 14,713 | 6,097 | @comvi/next@0.8.0-rc.4, @comvi/core@0.8.0-rc.4, @comvi/react@0.8.0-rc.4, server-only@0.0.1 |
| comvi-only | @comvi/nuxt client graph (fw-nuxt-client) | 36,032 | 15,366 | @comvi/core@0.8.0-rc.4, @comvi/vue@0.8.0-rc.4, @comvi/nuxt@0.8.0-rc.4 |
| comvi-only | @comvi/nuxt/i18n, comvi.i18n.ts (fw-nuxt-i18n) | 1,253 | 751 | @comvi/core@0.8.0-rc.4, @comvi/nuxt@0.8.0-rc.4 |
