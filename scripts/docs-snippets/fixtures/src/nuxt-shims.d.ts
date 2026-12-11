/**
 * Nuxt's auto-imports, as the globals they actually are.
 *
 * `@comvi/nuxt` registers its composables with `addImports` in
 * `packages/nuxt/src/module.ts`, so in a real Nuxt app `useI18n()` is in scope
 * in every `<script setup>` with no import line — which is exactly why the docs
 * never write one. Without this file every Nuxt fence failed TS2304 on the one
 * symbol the page is about: 7 in `packages/nuxt/README.md`, and 24 more on the
 * site that were papered over with `check=skip:nuxt-auto-imports`.
 *
 * Same class as `import.meta.env`: a global the reader's toolchain provides and
 * the docs project otherwise lacks. Not the same class as an augmented
 * `Catalogs` — nothing here changes how another fence typechecks, and it
 * is a root ONLY of projects that import `@comvi/nuxt` or carry a
 * `nuxt.config.ts`, so a React page cannot silently gain Nuxt globals.
 *
 * The types are the REAL ones, borrowed from the installed package rather than
 * restated: `typeof import(...)` means a composable whose signature moves breaks
 * the docs that use it, which is the whole point of the gate. The list is the
 * module's list, in the module's order — keep the two in step.
 *
 * `@comvi/nuxt` publishes no subpath for these files: its exports are the module (`.`) and
 * `./i18n`. The module registers them with Nuxt by absolute path, so the shim reaches them by
 * path too, through the `comvi-nuxt-runtime/*` alias the docs checkers define
 * (`<sdk root>/node_modules/@comvi/nuxt/dist/runtime/*`, typecheck.mjs and sfc-check.mjs).
 * The specifiers carry `.js`, the files' own names.
 */
declare global {
  const useI18n: typeof import("comvi-nuxt-runtime/composables/useI18n.js").useI18n;
  const useFormat: typeof import("comvi-nuxt-runtime/composables/useI18n.js").useFormat;
  const useLocaleHead: typeof import("comvi-nuxt-runtime/composables/useLocaleHead.js").useLocaleHead;
  const useLocaleParams: typeof import("comvi-nuxt-runtime/composables/useLocaleParams.js").useLocaleParams;
  const useLocalePath: typeof import("comvi-nuxt-runtime/composables/useLocalePath.js").useLocalePath;
  const useLocaleRoute: typeof import("comvi-nuxt-runtime/composables/useLocaleRoute.js").useLocaleRoute;
  const useLocales: typeof import("comvi-nuxt-runtime/composables/useLocales.js").useLocales;
  const useSwitchLocalePath: typeof import("comvi-nuxt-runtime/composables/useSwitchLocalePath.js").useSwitchLocalePath;

  /**
   * The SERVER utility, registered by `addServerImports`: a global in a Nitro handler.
   * Same status as the composables above and the same reason for being here.
   */
  const useTranslation: typeof import("comvi-nuxt-runtime/server/utils/useTranslation.js").useTranslation;

  /** Nuxt's own auto-imports, the handful the corpus's Nuxt fences reach for. */
  const defineNuxtConfig: typeof import("nuxt/config").defineNuxtConfig;
  const useRuntimeConfig: typeof import("nuxt/app").useRuntimeConfig;
  const navigateTo: typeof import("nuxt/app").navigateTo;
  const defineEventHandler: typeof import("h3").defineEventHandler;
  const createError: typeof import("h3").createError;
  const getRouterParams: typeof import("h3").getRouterParams;
  const getCookie: typeof import("h3").getCookie;
  const sendRedirect: typeof import("h3").sendRedirect;
  const useRouter: typeof import("nuxt/app").useRouter;
  const useNuxtApp: typeof import("nuxt/app").useNuxtApp;
  const $fetch: typeof import("ofetch").$fetch;
  const onMounted: typeof import("vue").onMounted;
  const computed: typeof import("vue").computed;
  const ref: typeof import("vue").ref;
}

export {};
