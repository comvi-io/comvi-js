import o0 from "/Users/eugenebalabai/Projects/comvi/js-sdk/.worktrees/rfixL/packages/nuxt/tests/.tmp-build-gPtT0s/app-router.options.mjs";
const prev = [o0].reverse().find((o) => o && o.routes);
const mark = (rs) => {
  for (const r of rs) {
    if (r.meta && r.meta.comvi && r.meta.comvi.key) r.sensitive = true;
    if (r.children) mark(r.children);
  }
  return rs;
};
export default {
  routes: (routes) => {
    const out = prev ? prev.routes(routes) : routes;
    return out && typeof out.then === "function"
      ? out.then((x) => mark(x || routes))
      : mark(out || routes);
  },
};
