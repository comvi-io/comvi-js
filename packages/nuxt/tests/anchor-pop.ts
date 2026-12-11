import type { RouterHistory } from "vue-router";

/**
 * The pop an in-page `#anchor` link sends in the browser: web history's popstate handler
 * calls the router's listener with the same location and `delta: 0`. Memory history sends
 * none for `go(0)` since vue-router 5.6, so the tests send it to the listeners the router
 * registers. Call before `createRouter()`.
 */
export function anchorPops(history: RouterHistory): () => void {
  type Listener = Parameters<RouterHistory["listen"]>[0];
  const listeners = new Set<Listener>();
  const listen = history.listen.bind(history);
  history.listen = (listener) => {
    listeners.add(listener);
    const stop = listen(listener);
    return () => {
      listeners.delete(listener);
      stop();
    };
  };
  return () => {
    const here = history.location;
    for (const listener of listeners) {
      listener(here, here, { type: "pop", direction: "", delta: 0 } as Parameters<Listener>[2]);
    }
  };
}
