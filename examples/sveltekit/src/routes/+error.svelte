<script lang="ts">
  import { page } from "$app/state";
  import { useI18n } from "@comvi/svelte";

  const ui = useI18n();
  const message = $derived(page.status === 404 ? ui.t("page.not_found.title") : page.error?.message);
</script>

<svelte:head>
  <title>{message}</title>
</svelte:head>

<h2>{message}</h2>
