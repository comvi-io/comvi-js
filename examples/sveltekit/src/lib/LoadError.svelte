<script lang="ts">
  import { useI18n } from "@comvi/svelte";

  const ui = useI18n();
  // False when this locale's catalog did not load and the English text shows.
  const own = $derived(ui.isReady && ui.i18n.has("app.title", { fallback: false }));
</script>

{#if !own && !ui.isFetching}
  <p class="note" role="alert">
    {ui.t("app.load_failed")}
    <button type="button" onclick={() => ui.i18n.load("default")}>{ui.t("app.retry")}</button>
  </p>
{/if}
