/**
 * `nuxt dev`: a saved catalog of `comvi.catalogs` is put in place in the open page, as
 * `comviTypes()` of `@comvi/vite-plugin` does it (`hot.ts` of the typegen package). Nuxt itself
 * renders the edit on the server.
 */
import { realpathSync } from "node:fs";
import { addVitePlugin } from "@nuxt/kit";
import { catalogHot, LocalSource } from "@comvi/typegen";
import type { CatalogDir } from "./catalogs";

/** `report`: say that a saved file does not parse; `comvi.types` says it when it is set. */
export function setupHot({ dir, source }: CatalogDir, fileTemplate?: string, report = true): void {
  // Vite names a file by its real path (a symlinked workspace).
  const layouts = [source, new LocalSource({ dir: realpathSync(dir), fileTemplate })];
  const hot = catalogHot(
    () => layouts,
    report ? (file, message) => console.error(`[@comvi/nuxt] ${file}: ${message}`) : undefined,
  );
  addVitePlugin(
    {
      name: "comvi-catalogs",
      enforce: "pre",
      ...hot.hooks,
      hotUpdate: {
        order: "post",
        async handler(update) {
          const env = this.environment;
          if (env !== update.server.environments.client) return;
          if (update.type === "delete") hot.forget(update.file);
          if (update.type === "update" && (await hot.save(env.hot, update))) return [];
        },
      },
      // Vite 5.
      async handleHotUpdate(update) {
        const { environments, ws } = update.server;
        if (!environments && (await hot.save(ws, update))) return [];
      },
    },
    { build: false },
  );
}
