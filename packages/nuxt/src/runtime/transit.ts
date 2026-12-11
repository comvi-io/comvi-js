import { createError } from "#app";

/**
 * The page of a transit record (`routes.ts`, `transitHeads`), which is never shown: the route
 * middleware answers every URL such a record matches, with a redirect to the public path or
 * with its own 404, before the navigation reaches a page. Rendered all the same (the middleware
 * is not in the chain), the URL is no page: the 404 the middleware answers "no page" with.
 */
export default {
  name: "ComviTransit",
  setup() {
    throw createError({ statusCode: 404, statusMessage: "Page not found", fatal: true });
  },
};
