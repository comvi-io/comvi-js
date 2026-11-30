// Framework size fixture (runtime files by PATH: @comvi/nuxt exports no runtime subpath): THE DEFAULT nuxt CLIENT graph — the runtime plugin and the
// `useI18n` composable on the host the generated `#build/comvi.i18n` template builds
// when `i18nModule` is unset.
import plugin from "../node_modules/@comvi/nuxt/dist/runtime/plugin.js";
import { useI18n } from "../node_modules/@comvi/nuxt/dist/runtime/composables/useI18n.js";
import { createI18n } from "@comvi/vue";

// Template default branch, client half: `createComviI18n`.
const i18n = createI18n({ locale: "en", ssrLocale: "en" });

// Hydration path: the SSR-serialized catalog arrives as plain data.
i18n.addMessages({ en: { greeting: "Hello, {name}!" } } as never);

console.log(plugin, useI18n, i18n.t("greeting" as never, { name: "world" } as never));
