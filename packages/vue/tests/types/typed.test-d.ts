/**
 * Types of the binding with generated catalogs (typegen v2 emits catalogs.d.ts). Compiled
 * by `pnpm test:types` (vue-tsc, tsconfig.test-types.json): every `@ts-expect-error` must
 * fire, and every other line must compile. Templates: Typed.vue.
 */
import { h, type ComponentCustomProperties, type VNodeArrayChildren, type VNodeChild } from "vue";
import type { BoundTFor, TComponentFor, TFor } from "@comvi/core/internal";
import {
  createI18n,
  T,
  useI18n,
  type Children,
  type NsArg,
  type TagComponent,
  type TagSlotProps,
  type UseI18n,
} from "../../src";

createI18n({ locale: "en" });
// The `namespaces` option takes declared names, or a `string` (COM-209).
createI18n({ locale: "en", namespaces: ["default", "shop"] });
declare const fromUrl: string;
createI18n({ locale: "en", namespaces: [fromUrl] });
// @ts-expect-error a misspelt namespace in the `namespaces` option
createI18n({ locale: "en", namespaces: ["acount"] });

export function setup() {
  const { t, locale, dir, isFetching, setLocale, T: DT } = useI18n();
  const s: string = t("greeting", { name: "Ann" });
  // A rich key may still render a string: a handler can return one, and a missing key
  // renders its key text (lot 4d) — the type says so.
  const r: string | VNodeArrayChildren = t("terms", { link: (c) => h("a", c) });
  // @ts-expect-error a rich key is not always parts: this handler returns a string
  const r2: VNodeArrayChildren = t("terms", { link: () => "terms" });
  void r2;
  // The registered TagChildren types an inline handler's argument: text, or the parts.
  t("terms", {
    link: (c) => {
      const child: Children = c;
      return h("a", child);
    },
  });
  // @ts-expect-error a handler's argument is text or the parts, not a number
  t("terms", { link: (c: number) => c });
  const n: string = t("cart.title", { ns: "shop", count: 2 });
  const m: string = t("greeting", { name: "Ann", markers: false });
  const shop = useI18n("shop");
  // Every member of the result is read-only (K2 review item 7); `locale.value` is the switch.
  // @ts-expect-error locale is read-only
  shop.locale = useI18n("shop").locale;
  // @ts-expect-error t is read-only
  shop.t = useI18n("shop").t;
  // The namespace type argument is the value's own (C3, K2 review item 2): it cannot promise
  // other keys than those of the namespace read.
  const explicit: string = useI18n<"shop">("shop").t("cart.title", { count: 1 });
  // @ts-expect-error a namespace type argument without the namespace argument
  useI18n<"shop">();
  // @ts-expect-error nor with an `undefined` argument
  useI18n<"shop">(undefined);
  // @ts-expect-error a type argument that disagrees with the value
  useI18n<"shop">("default");
  // @ts-expect-error a type argument with an undeclared member
  useI18n<"shop" | "typo">("shop");
  // @ts-expect-error `string` is no declared namespace
  useI18n<string>();
  void explicit;
  useI18n(undefined);
  // A namespace that may be `undefined` reads `default` or `shop`: its t takes a key of both.
  const maybe = useI18n(Math.random() ? ("shop" as const) : undefined);
  const common: string = maybe.t("shared", { m: "x", n: 1 });
  // @ts-expect-error a key only `shop` has
  maybe.t("cart.title", { count: 1 });
  // @ts-expect-error the params of one namespace only
  maybe.t("shared", { m: "x" });
  void common;
  // A wrapper hook forwards a namespace typed `NsArg<string>`.
  const useFeature = <N extends NsArg<string>>(ns: N) => useI18n(ns);
  const viaWrapper: string = useFeature("shop").t("cart.title", { count: 1 });
  void viaWrapper;
  const c: string = shop.t("cart.title", { count: 1 });
  // @ts-expect-error a rich key renders its parts, not a string
  const e1: string = t("terms", { link: (x) => x });
  // @ts-expect-error missing param
  t("greeting");
  // @ts-expect-error typo key
  t("greting", { name: "x" });
  // @ts-expect-error a default-namespace key on the shop t
  shop.t("title");
  // The bound <T> of useI18n("shop") is typed by the shop keys (R3-5(b)).
  const ShopT = shop.T;
  const bt: VNodeChild = ShopT({ i18nKey: "cart.title", count: 1, markers: false });
  // @ts-expect-error a default-namespace key on the bound shop <T>
  ShopT({ i18nKey: "greeting", name: "x" });
  // @ts-expect-error missing param on the bound <T>
  ShopT({ i18nKey: "cart.title" });
  // @ts-expect-error a typo on the bound <T> (the key errs; its params stay loose, R3-2)
  ShopT({ i18nKey: "cart.titel", count: 1 });
  // A tag param is optional on <T>: a slot of the tag's name may give the handler.
  T({ i18nKey: "terms" });
  DT({ i18nKey: "terms" });
  const l: string = locale.value;
  locale.value = "de";
  // @ts-expect-error the locale is a string
  locale.value = 1;
  const d: "ltr" | "rtl" = dir.value;
  const b: boolean = isFetching.value;
  // @ts-expect-error isFetching is read-only
  isFetching.value = true;
  // setLocale resolves with the failure or nothing: exactly Promise<Error | undefined>.
  const p: [Same<ReturnType<typeof setLocale>, Promise<Error | undefined>>, unknown] = [
    true,
    setLocale("de"),
  ];
  const u: UseI18n["t"] = t;
  return [s, r, n, m, c, e1, bt, l, d, b, p, u];
}

/**
 * The binding's types ARE the core's guarded ones (R3-2 typo guard): the types bench
 * (scripts/types-bench/gen.mjs VUE_LIB) measures `TComponentFor` / `BoundTFor` / `TFor` at
 * 5k/20k keys, so these identities are what makes its counts the binding's. A wrapper that
 * drops the guard (`K extends KeysOf[N]` without `| NotAKey`) or distributes over the keys
 * fails here, not only in an editor that hangs.
 */
type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
type C = Readonly<Record<string, TagComponent>>;
export const sameT: Equal<typeof T, TComponentFor<VNodeChild, 1, C, TagSlotProps>> = true;
export const sameBound: Equal<
  UseI18n<"shop">["T"],
  BoundTFor<"shop", VNodeChild, 1, C, TagSlotProps>
> = true;
export const sameBoundDefault: Equal<
  UseI18n["T"],
  BoundTFor<"default", VNodeChild, 1, C, TagSlotProps>
> = true;
export const sameTr: Equal<UseI18n<"shop">["t"], TFor<"shop", VNodeArrayChildren>> = true;
export const same$t: Equal<
  ComponentCustomProperties["$t"],
  TFor<"default", VNodeArrayChildren>
> = true;

// A slot named after a tag gets the TEXT of the tag's content (lot 4b): a string, never the
// parts a handler attribute gets.
export const slotText = (slot: TagSlotProps): string => slot.children;
// @ts-expect-error a slot's children are text, not a list of parts
export const slotParts = (slot: TagSlotProps): VNodeArrayChildren => slot.children;

/** `true` only when A and B are the same type (not merely assignable either way). */
type Same<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
