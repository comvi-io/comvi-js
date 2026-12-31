/**
 * `nuxt dev`: a saved catalog of `comvi.catalogs` is put in place in the open page, as
 * `comviTypes()` of `@comvi/vite-plugin` does it (`hot.ts` of the typegen package). Nuxt itself
 * renders the edit on the server.
 */
import { realpathSync } from "node:fs";
import path from "node:path";
import { addVitePlugin } from "@nuxt/kit";
import { catalogHot, LocalSource } from "@comvi/typegen";
import type { CatalogDir } from "./catalogs";
import type { NuxtI18nOptions } from "./types";

export function setupHot(
  { dir, source }: CatalogDir,
  { catalogs, types }: NuxtI18nOptions,
  root: string,
): void {
  const fileTemplate = catalogs!.fileTemplate;
  // The watcher of `comvi.types` over the same files says that one does not parse.
  const reported =
    types && path.resolve(root, types.from) === dir && types.fileTemplate === fileTemplate;
  // Vite names a file by its real path (a symlinked workspace).
  const layouts = [source, new LocalSource({ dir: realpathSync(dir), fileTemplate })];
  const hot = catalogHot(
    layouts,
    reported ? undefined : (file, message) => console.error(`[@comvi/nuxt] ${file}: ${message}`),
  );
  addVitePlugin(
    {
      name: "comvi-catalogs",
      enforce: "pre",
      ...hot.hooks,
      // Nuxt may run a server for the browser and one for the render: one record of what both serve.
      configureServer: (server) => hot.open(server),
      hotUpdate: {
        order: "post",
        async handler(update) {
          const { server, type } = update;
          if (this.environment !== server.environments.client || type !== "update") return;
          if (await hot.save(server, update)) return [];
        },
      },
      // Vite 5.
      async handleHotUpdate(update) {
        const { server } = update;
        if (!server.environments && (await hot.save(server, update))) return [];
      },
    },
    { build: false },
  );
}
