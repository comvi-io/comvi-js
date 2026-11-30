/**
 * The catalog store is opaque (lot K1 item 3): made by `createCatalogStore()`, passed to the
 * loaders, and nothing else — no method an app can call, none it can implement, and no
 * `Fetched` tuple promising a whole `Response`. Checked by `tsc -p tsconfig.tests.json`
 * (`pnpm typecheck`): an unused `@ts-expect-error` fails the check.
 */
import { api, cdn, createCatalogStore, type CatalogStore } from "../../src/cdn";
// @ts-expect-error the loaders' seam with a store is not exported
import type { Fetched } from "../../src/cdn";

export function opaque(): unknown[] {
  const store: CatalogStore = createCatalogStore({ ttl: 1 });
  // @ts-expect-error nothing on a store is callable
  store.g("https://cdn.example/en.json", async () => [{}, new Response()]);
  // @ts-expect-error an app cannot hand the loaders a store of its own
  const custom: CatalogStore = { g: () => ({}) };
  return [
    cdn("https://cdn.example", { store }),
    api("https://api.example", { key: "k", store }),
    custom,
    null as unknown as Fetched,
  ];
}
