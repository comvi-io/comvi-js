import "server-only";
import { cdn, createGetI18n } from "@comvi/next";
import { CDN, NAMESPACES, routing } from "./routing";

export const getI18n = createGetI18n({
  ...routing,
  fallbackLocale: "en",
  namespaces: NAMESPACES,
  timeZone: "UTC",
  loader: cdn(CDN),
});
