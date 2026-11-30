"use client";

import type { ReactNode } from "react";
import { cdn, devtools, I18nClientOptions } from "@comvi/next";
import { CDN } from "./routing";

const loader = cdn(CDN);

/** The browser instance's options, above the server provider: the loader and devtools(). */
export function WithDevtools({ children }: { children: ReactNode }) {
  return (
    <I18nClientOptions loader={loader} plugins={[devtools()]}>
      {children}
    </I18nClientOptions>
  );
}
