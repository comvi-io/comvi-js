<script lang="ts">
  import { applyHandover, setI18n, useI18n } from "../../src";

  // A root layout as SvelteKit keeps it across client navigation: built once from the first
  // payload, then every later payload (`out.next(data)`) applied before the DOM updates.
  // `reread`: the effect also reads the instance's state, so it runs again on every publish.
  let { i18n, first, keys, ns, out, frames = [], reread = false }: Record<string, any> = $props();
  // svelte-ignore state_referenced_locally
  let data = $state.raw(first);
  // svelte-ignore state_referenced_locally
  out.next = (d: unknown) => (data = d);
  // svelte-ignore state_referenced_locally
  setI18n(i18n);
  // svelte-ignore state_referenced_locally
  const r = useI18n(ns);
  $effect.pre(() => {
    applyHandover(i18n, data.catalogs);
    if (reread) void r.locale;
  });
  $effect.pre(
    () =>
      void frames.push(
        `${r.isReady}/${r.isFetching}|${keys.map((k: string) => `${r.locale}:${r.t(k)}`).join(",")}`,
      ),
  );
</script>

{#each keys as k (k)}<p>{r.locale}|{r.t(k)}</p>{/each}
