// Framework size fixture (runtime files by PATH: @comvi/nuxt exports no runtime subpath): the UPPER BOUND of a nuxt app's comvi graph — the same
// runtime plugin, `useI18n` composable and server translation loader as the other two
// nuxt rows, on a `i18nModule` host that composed EVERY capability: ICU, loader, plugin
// host and devtools discovery.
import plugin from "../node_modules/@comvi/nuxt/dist/runtime/plugin.js";
import { useI18n } from "../node_modules/@comvi/nuxt/dist/runtime/composables/useI18n.js";
import { loadMessages } from "../node_modules/@comvi/nuxt/dist/runtime/server/utils/loadMessages.js";
import { createI18n } from "@comvi/core";
import { icuCompiler } from "@comvi/core/icu";
import { attachLoader } from "@comvi/core/loader";
import { plugins } from "@comvi/core/plugins";
import { devtools } from "@comvi/core/devtools";
import { createI18nFromCore } from "@comvi/vue";

// The user's i18nModule default export, inlined. Loader and plugin host exist
// before the catalog is ingested; discovery attaches last.
const host = createI18n({ locale: "en", compiler: icuCompiler }).use(attachLoader).use(plugins());
host.addMessages({ en: { greeting: "Hello, {name}!" } });
host.use(devtools({ exposeGlobal: false }));

const i18n = createI18nFromCore(host, { ssrLocale: "en" });

console.log(
  plugin,
  useI18n,
  loadMessages,
  i18n.t("greeting" as never, { name: "world" } as never),
  host.getLoader(),
  host.getPluginData("any"),
  host.instanceId,
);
