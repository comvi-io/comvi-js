// `#comvi/catalog-routes` as the module generates it (src/module.ts `catalogRoutes`), for an app
// with one catalog route, one POST-only route and a catch-all under `/files`.
export const routes = [
  { path: "/api/i18n/:locale/:ns", method: "get" },
  { path: "/api/upload", method: "post" },
  { path: "/files/**" },
];
