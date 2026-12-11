/**
 * The catalog store as an app sees it through the EMITTED declarations (`@comvi/core/cdn`'s
 * dist `.d.ts`, re-exported by this package's root): opaque — nothing callable, nothing an app
 * can implement (core lot K1 item 3). Checked by `tsc -p tsconfig.tests.json`
 * (`pnpm typecheck`): an unused `@ts-expect-error` fails it.
 */
import { api, cdn, createCatalogStore, type CatalogStore } from "../src";

export function emittedStoreIsOpaque(): unknown[] {
  const store: CatalogStore = createCatalogStore({ ttl: 1 });
  // @ts-expect-error nothing on a store is callable
  store.g("https://cdn.example/en.json", async () => [{}, new Response()]);
  // @ts-expect-error an app cannot hand the loaders a store of its own
  const custom: CatalogStore = { g: () => ({}) };
  return [
    cdn("https://cdn.example", { store }),
    api("https://api.example", { key: "k", store }),
    custom,
  ];
}
