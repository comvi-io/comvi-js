import { defineComponent, h } from "vue";

/** Nuxt's own `resolveRouteObject`: a hash without its `#` becomes a part of the path. */
const hrefOf = (to: { path?: string; query?: Record<string, string>; hash?: string }) => {
  const query = new URLSearchParams(to.query).toString();
  return (to.path || "/") + (query && `?${query}`) + (to.hash || "");
};

export const NuxtLink = defineComponent({
  name: "NuxtLink",
  props: {
    to: {
      type: [String, Object],
      required: true,
    },
    href: [String, Object],
    target: String,
    rel: String,
    noRel: Boolean,
    prefetch: Boolean,
    noPrefetch: Boolean,
    activeClass: String,
    exactActiveClass: String,
    prefetchedClass: String,
    replace: Boolean,
    ariaCurrentValue: String,
    external: Boolean,
  },
  setup(props, { slots }) {
    return () =>
      h(
        "a",
        {
          href: typeof props.to === "string" ? props.to : hrefOf(props.to as object),
          target: props.target,
          rel: props.rel,
        },
        slots.default?.(),
      );
  },
});
