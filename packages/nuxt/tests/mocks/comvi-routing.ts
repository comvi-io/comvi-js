/**
 * The generated `#build/comvi.routing` / `#comvi/routing`: the routing options the module bakes
 * at build. A test steers them through `mockRuntimeConfig.public.comvi` (its storage here).
 */
import type { RoutingData } from "../../src/types";
import { mockRuntimeConfig } from "./nuxt-app";

export const routing = new Proxy({} as RoutingData, {
  get: (_t, key) => Reflect.get(mockRuntimeConfig.public.comvi, key),
  has: (_t, key) => key in mockRuntimeConfig.public.comvi,
  ownKeys: () => Reflect.ownKeys(mockRuntimeConfig.public.comvi),
  getOwnPropertyDescriptor: (_t, key) => ({
    ...Reflect.getOwnPropertyDescriptor(mockRuntimeConfig.public.comvi, key),
    configurable: true,
  }),
});
