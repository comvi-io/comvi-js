// Framework size fixture (an app WITHOUT `comvi.pathnames`, WITH `comvi.domains` and `comvi.alternateLinks`, lot D1): the Nuxt SERVER graph of @comvi/nuxt 0.8 (for the record, not a
// transfer cost) — the client graph's modules built with `import.meta.server`, plus the
// Nitro utility `useTranslation(event)` and the request-end Nitro plugin. Reached by PATH, as
// the client row: the module registers them; no `exports` subpath reaches them.
import plugin from "@comvi/nuxt/dist/runtime/plugin.js";
import middleware from "@comvi/nuxt/dist/runtime/middleware/i18n.global.js";
import start from "@comvi/nuxt/dist/runtime/middleware/start.global.js";
// The page of the transit records (`as-needed` without domains, `never`).
import transit from "@comvi/nuxt/dist/runtime/transit.js";
import { useI18n, useFormat } from "@comvi/nuxt/dist/runtime/composables/useI18n.js";
import { useLocalePath } from "@comvi/nuxt/dist/runtime/composables/useLocalePath.js";
import { useSwitchLocalePath } from "@comvi/nuxt/dist/runtime/composables/useSwitchLocalePath.js";
import { useLocaleHead } from "@comvi/nuxt/dist/runtime/composables/useLocaleHead.js";
import T from "@comvi/nuxt/dist/runtime/components/T.js";
import NuxtLinkLocale from "@comvi/nuxt/dist/runtime/components/NuxtLinkLocale.js";
// What `#build/comvi.pathnames` is in an app WITH `comvi.pathnames`: the core's matcher and the
// route name table (the map's data, `#build/comvi.pathnames-data`, is the app's and external).
// Every export, as the template's `export *` re-exports them (no list of names to go stale).
import * as routing from "@comvi/nuxt/dist/runtime/routing/no-map.js";
// What `#build/comvi.hosts` is WITH `comvi.domains` and `comvi.alternateLinks: true`: the module's
// template, the domains' data written as `{}` (the app's, not the package's).
import { appHosts } from "@comvi/nuxt/dist/runtime/routing/use-hosts.js";
import { domains, alternateLinks } from "@comvi/nuxt/dist/runtime/_vendor/locale-routing.js";
const hosts = appHosts([domains, ...(import.meta.server ? [alternateLinks({})] : [])], {});
import { useTranslation } from "@comvi/nuxt/dist/runtime/server/utils/useTranslation.js";
import requestEnd from "@comvi/nuxt/dist/runtime/server/plugins/comvi.js";
// The catalog middleware the module adds to Nitro (COMVI-125).
import catalog from "@comvi/nuxt/dist/runtime/server/middleware/catalog.js";

console.log(
  plugin,
  middleware,
  start,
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
  useTranslation,
  requestEnd,
  catalog,
);
