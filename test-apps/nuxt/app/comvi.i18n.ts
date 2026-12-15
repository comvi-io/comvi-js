import { defineI18nOptions, type Plugin } from "@comvi/nuxt/i18n";
import { probe } from "./probe";

/**
 * The e2e's count of server instances (lot 7 lifecycle): every instance runs this plugin;
 * `destroy()` runs its teardown. On a server only; the browser counts nothing.
 */
const lifecycle: Plugin = {
  name: "e2e-lifecycle",
  setup: () => {
    if (typeof window !== "undefined") return;
    probe.created++;
    return () => void probe.destroyed++;
  },
};

// ONE loader for the server render, the browser and Nitro routes. On a server `event` is
// the request: its `$fetch` forwards the user's cookies and calls the app's route
// in-process. In the browser `event` is undefined and the global `$fetch` sends them.
// `retry: 0`: one attempt; a retry is `i18n.load(ns)`. The `x-comvi-catalog` header is
// optional (the module tells a catalog request by the loader's own call, not by a header).
// The e2e turns the whole catalog route into a missing one (cookie `e2e-missing=api` or
// `=out`), or into a page (`=page`: `/cached`, a cached page), with or without the header
// (`e2e-nohdr=1`); the server's sub-requests forward the cookies.
const url = (locale: string, ns: string, missing?: string) =>
  missing === "api"
    ? `/api/nowhere/${locale}/${ns}`
    : missing === "out"
      ? `/elsewhere/${locale}/${ns}`
      : missing === "page"
        ? "/cached"
        : `/api/i18n/${locale}/${ns}`;

export default defineI18nOptions((event) => {
  const fetch = event?.$fetch ?? $fetch;
  const cookie = event?.headers.get("cookie");
  const missing = cookie?.match(/e2e-missing=(api|out|page)/)?.[1];
  const headers: Record<string, string> = cookie?.includes("e2e-nohdr=1")
    ? {}
    : { "x-comvi-catalog": "1" };
  return {
    loader: (locale, ns, signal) => {
      if (typeof window === "undefined")
        signal.addEventListener("abort", () => void probe.aborted++);
      return fetch(url(locale, ns, missing), {
        signal,
        retry: 0,
        headers,
      });
    },
    plugins: [lifecycle],
  };
});
