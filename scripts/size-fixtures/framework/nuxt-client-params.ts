// Framework size fixture: the Nuxt CLIENT graph of @comvi/nuxt 0.8 — the plugin (the
// instance from the server's snapshot), the route middleware, the auto-imported
// composables a page calls (`useI18n`, `useFormat`, the routing ones) and the
// components (`<T>`, `<NuxtLinkLocale>`), on @comvi/vue and @comvi/core. Reached by PATH: the
// module registers these files with Nuxt by absolute path, and no `exports` subpath reaches
// them (the row lists them in `files`).
// Unlike `nuxt-client.ts`, it has the middleware of `definePageMeta({ localeParams })`, which the
// module registers in every app.
import plugin from "@comvi/nuxt/dist/runtime/plugin.js";
import middleware from "@comvi/nuxt/dist/runtime/middleware/i18n.global.js";
import start from "@comvi/nuxt/dist/runtime/middleware/start.global.js";
import localeParams from "@comvi/nuxt/dist/runtime/middleware/locale-params.global.js";
// The page of the transit records (`as-needed` without domains, `never`).
import transit from "@comvi/nuxt/dist/runtime/transit.js";
import { useI18n, useFormat } from "@comvi/nuxt/dist/runtime/composables/useI18n.js";
import { useLocalePath } from "@comvi/nuxt/dist/runtime/composables/useLocalePath.js";
import { useSwitchLocalePath } from "@comvi/nuxt/dist/runtime/composables/useSwitchLocalePath.js";
import { useLocaleHead } from "@comvi/nuxt/dist/runtime/composables/useLocaleHead.js";
import T from "@comvi/nuxt/dist/runtime/components/T.js";
import NuxtLinkLocale from "@comvi/nuxt/dist/runtime/components/NuxtLinkLocale.js";
// What `#build/comvi.pathnames` is in an app WITHOUT `comvi.pathnames` (the module's template
// re-exports it): the prefix only.
// Every export, as the template's `export *` re-exports them (no list of names to go stale).
import * as routing from "@comvi/nuxt/dist/runtime/routing/no-map.js";
// What `#build/comvi.hosts` is WITHOUT `comvi.domains` and `comvi.alternateLinks` (lot D1).
import * as hosts from "@comvi/nuxt/dist/runtime/routing/no-hosts.js";

console.log(
  plugin,
  middleware,
  start,
  localeParams,
  transit,
  useI18n,
  useFormat,
  useLocalePath,
  useSwitchLocalePath,
  useLocaleHead,
  T,
  NuxtLinkLocale,
  routing,
  hosts,
);
