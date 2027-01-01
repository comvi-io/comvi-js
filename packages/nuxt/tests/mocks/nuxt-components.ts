import { defineComponent, h } from "vue";

/** Nuxt's own `resolveRouteObject`: no `?` of an empty query, and the hash as it is written. */
const hrefOf = (to: { path?: string; query?: Record<string, string>; hash?: string }) => {
  const [path = "", own = ""] = (to.path || "/").split("?");
  const query = new URLSearchParams([
    ...new URLSearchParams(own),
    ...new URLSearchParams(to.query),
  ]).toString();
  return path + (query && `?${query}`) + (to.hash || "");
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
