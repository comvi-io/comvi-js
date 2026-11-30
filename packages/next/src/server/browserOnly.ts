import type { detect as Detect, persist as Persist } from "@comvi/core/plugins";
import type { devtools as Devtools } from "@comvi/core/devtools";

/**
 * The server build of the root's browser plugins. They read and write the browser (the URL,
 * cookies, storage, the extension): a Server Component that calls one gets this error, not an
 * `undefined` call. Give them to the browser instance: `<I18nClientOptions plugins>` in a
 * `"use client"` module.
 */
const browserOnly = (name: string, call: string) => (): never => {
  throw Error(
    `[@comvi/next] ${name}() runs in the browser, not in a Server Component: pass it in <I18nClientOptions plugins={[${call}]}> from a "use client" module`,
  );
};

export const detect: typeof Detect = browserOnly("detect", "detect({ locales })");
export const persist: typeof Persist = browserOnly("persist", "persist()");
export const devtools: typeof Devtools = browserOnly("devtools", "devtools()");
