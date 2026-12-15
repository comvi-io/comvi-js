import { cdn, defineI18nOptions, devtools } from "@comvi/nuxt/i18n";
import { useRuntimeConfig } from "#imports";
import { reportMissingKey } from "./composables/missingKeys";

// The functions of the i18n instance; its data (locales, the fallback, the time zone,
// the catalogs directory) are `comvi` in nuxt.config.ts. The module calls this once in
// the browser and once per server request. `catalogs` are the files of that directory:
// with no `loader` here, the module loads them itself.
export default defineI18nOptions((event, { catalogs }) => {
  // Set NUXT_PUBLIC_COMVI_CDN_URL to load your Comvi project's published catalogs
  // instead; the bundled files stay as the fallback if the CDN is down.
  const cdnUrl = useRuntimeConfig(event).public.comviCdnUrl as string;
  return {
    loader: cdnUrl ? cdn(cdnUrl, { fallback: catalogs }) : undefined,
    // Makes the instance visible to the Comvi browser extension.
    plugins: [devtools()],
    // t() never throws: every problem is reported here. A missing key is reported while a
    // component renders, so the counter updates after the render, and only in the
    // browser, where the count is shown.
    onError(error) {
      if (error.code === "missing_key" && typeof window !== "undefined")
        queueMicrotask(() => reportMissingKey(`${error.ns}:${error.key}`));
    },
  };
});
