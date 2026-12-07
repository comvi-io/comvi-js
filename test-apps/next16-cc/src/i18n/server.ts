import { cdn, createCatalogStore, createGetI18n } from "@comvi/next";
import { routing } from "./routing";

// comvi-e2e (the `next16-cc-cdn*` stands of the smoke runner): the catalogs from a CDN, the run's
// catalog mock at `COMVI_E2E_CDN`, with `next: { revalidate }` as the README says Cache Components
// needs (`COMVI_E2E_CDN_REVALIDATE` seconds, 60 by default); `COMVI_E2E_CDN_BARE=1` leaves it out
// (a build that must fail); `COMVI_E2E_CDN_STORE=1` adds a `createCatalogStore()` beside it.
const CDN = process.env.COMVI_E2E_CDN;
const revalidate = Number(process.env.COMVI_E2E_CDN_REVALIDATE ?? 60);

export const getI18n = createGetI18n({
  ...routing,
  fallbackLocale: "en",
  timeZone: "UTC",
  loader: CDN
    ? cdn(CDN, {
        root: false,
        ...(process.env.COMVI_E2E_CDN_STORE === "1" ? { store: createCatalogStore() } : {}),
        ...(process.env.COMVI_E2E_CDN_BARE === "1" ? {} : { next: { revalidate } }),
      })
    : async (locale, ns) =>
        (ns === "default"
          ? await import(`../locales/${locale}.json`)
          : await import(`../locales/${ns}/${locale}.json`)
        ).default,
});
