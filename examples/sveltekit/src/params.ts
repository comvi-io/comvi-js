import { defineParams } from "@sveltejs/kit/params";
import { locales } from "./lib/locales.ts";

export const params = defineParams({
  locale: (param: string) => (locales.includes(param) ? param : undefined),
});
