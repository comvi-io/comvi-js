"use client";

import type { ReactNode } from "react";
import { I18nClientOptions, type Loader } from "@comvi/next";

/**
 * The optional browser loader (C2): a public source the browser may ask for a catalog no
 * payload brought. A function, so it lives in this client module, never in a server prop.
 */
const loader: Loader = async (locale, ns, signal) => {
  const res = await fetch(`${process.env.NEXT_PUBLIC_COMVI_E2E_CATALOGS}/${ns}/${locale}.json`, {
    signal,
  });
  if (!res.ok) throw new Error(`${ns}/${locale}: ${res.status}`);
  return res.json();
};

/**
 * The browser instance's options, above the layout's server `<I18nProvider>`: the browser
 * loader. The server's `fallbackLocale` reaches the browser instance through the provider.
 */
export function ClientOptions({ children }: { children: ReactNode }) {
  return <I18nClientOptions loader={loader}>{children}</I18nClientOptions>;
}
