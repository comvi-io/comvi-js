import { defineI18nOptions } from "@comvi/nuxt/i18n";

// comvi-e2e (lot D2): the layer's factory, the app's own removed by the `*-d2` stands. The same
// catalog route as the app's; every server instance marks the response, so the stand sees that
// THIS factory ran (`x-comvi-factory: layer`).
export default defineI18nOptions((event) => {
  const fetch = event?.$fetch ?? $fetch;
  if (event && !event.node.res.headersSent) event.node.res.setHeader("x-comvi-factory", "layer");
  return {
    loader: (locale, ns, signal) =>
      fetch(`/api/i18n/${locale}/${ns}`, { signal, retry: 0, headers: { "x-comvi-catalog": "1" } }),
  };
});
