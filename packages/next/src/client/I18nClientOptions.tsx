"use client";

import { createElement, type ReactElement, type ReactNode } from "react";
import { useOuterI18n } from "@comvi/react/internal";
import { BrowserOptionsContext, type BrowserOptions } from "./context";

declare const __DEV__: boolean;

export interface I18nClientOptionsProps extends BrowserOptions {
  children?: ReactNode;
}

/** Development: the misplaced-options warning is shown once per page load. */
let warned = false;

/**
 * The browser instance's options — `onError`, `plugins`, `loader`, `missing` — given from an
 * app's own `"use client"` component rendered ABOVE the server `<I18nProvider>` (in the root
 * layout): functions cannot cross from a Server Component, and a hook may compute them. They
 * are read once, when the provider below creates the browser instance; `fallbackLocale` and
 * `formats` are the server's. A nested `<I18nProvider>` of the same locale joins that instance
 * and reads none.
 *
 * @example
 * ```tsx
 * // src/i18n/client.tsx
 * "use client";
 * import { I18nClientOptions, devtools } from "@comvi/next";
 *
 * export function ClientOptions({ children }: { children: React.ReactNode }) {
 *   return <I18nClientOptions plugins={[devtools()]}>{children}</I18nClientOptions>;
 * }
 * ```
 */
export function I18nClientOptions({ children, ...options }: I18nClientOptionsProps): ReactElement {
  const outer = useOuterI18n();
  if (__DEV__ && outer && !warned) {
    warned = true;
    console.warn(
      "[@comvi/next] <I18nClientOptions> is inside an <I18nProvider> whose browser instance already exists: its options reach only a provider below it that creates a new instance (another locale). Put it above the outermost <I18nProvider> (in the root layout).",
    );
  }
  return createElement(BrowserOptionsContext.Provider, { value: options }, children);
}
