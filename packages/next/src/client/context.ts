"use client";

import { createContext } from "react";
import type { I18nOptions } from "@comvi/react";

/**
 * The options only the browser instance may have: functions and objects that cannot cross
 * the RSC boundary. `fallbackLocale` and `formats` are not here: the server's travel as data
 * from the server `<I18nProvider>` and win.
 */
export type BrowserOptions = Pick<I18nOptions, "onError" | "plugins" | "loader" | "missing">;

/** Read once, by the boundary that creates a browser instance (its `useState` initializer). */
export const BrowserOptionsContext = createContext<BrowserOptions | undefined>(undefined);
