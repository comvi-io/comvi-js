import { createRouter, defineEventHandler, setResponseHeader, setResponseStatus } from "h3";
import type { H3Event } from "h3";
import { routes } from "#comvi/catalog-routes";
import { inCatalogScope } from "../../utils/catalog-scope";

let router: ReturnType<typeof createRouter> | undefined;
const route = () => true;

/**
 * The app's catalog requests that no Nitro route answers. A request made by the app's loader on
 * the server (the catalog scope) to a URL that only Nuxt's renderer would answer (a page, a
 * payload, an island, a URL nothing serves) gets a 404 here, the last middleware before Nitro's
 * router: before the route cache, so it neither waits for nor fills a cached render, and before
 * any render, so no page is rendered for it and no error page either. Static files and the app's
 * own middleware answered earlier. Every other request passes untouched.
 *
 * The routes are the app's server routes, read at build time (`#comvi/catalog-routes`), matched
 * by h3's own router as Nitro's router matches them, method included.
 */
export default defineEventHandler((event) => {
  if (!inCatalogScope()) return;
  if (!router) {
    router = createRouter();
    for (const { path, method } of routes) router.use(path, route, method);
  }
  // A matched route makes the router call `route` (a promise); no match returns nothing.
  if (router.handler({ path: event.path, method: event.method, context: {} } as H3Event)) return;
  setResponseStatus(event, 404, "No catalog route");
  setResponseHeader(event, "cache-control", "no-store");
  return { statusCode: 404, statusMessage: "No catalog route" };
});
