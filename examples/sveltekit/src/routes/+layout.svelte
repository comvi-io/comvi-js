<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import {
    applyHandover,
    createI18n,
    persist,
    setI18n,
    useI18n,
    type Handover,
  } from "@comvi/svelte";
  import { options } from "../lib/i18n";
  import LoadError from "../lib/LoadError.svelte";
  import Switcher from "../lib/Switcher.svelte";
  import "../app.css";

  let { data, children }: { data: Handover; children: Snippet } = $props();

  // The root layout stays mounted: one instance for the whole visit, from the first data.
  const i18n = untrack(() => createI18n({ ...options, ...data, plugins: [persist()] }));
  setI18n(i18n);
  const ui = useI18n();

  // A client navigation to another locale brings new data: its catalogs, then its locale.
  // A plain variable, so `$effect.pre` runs again on new data only.
  let routeLocale = i18n.locale;
  let failed = $state<string>();
  async function switchTo(locale: string) {
    failed = undefined;
    routeLocale = locale;
    if (await i18n.setLocale(locale)) {
      failed = locale;
      // The switcher's link to the page on screen brings this locale again, and asks again.
      routeLocale = i18n.locale;
    }
  }
  $effect.pre(() => {
    applyHandover(i18n, data.catalogs);
    if (data.locale !== routeLocale) void switchTo(data.locale);
  });

  $effect(() => {
    document.documentElement.lang = ui.locale;
    document.documentElement.dir = ui.dir;
  });
</script>

<main>
  <header>
    <h1>{ui.t("app.title")}</h1>
    <Switcher />
  </header>
  {#if failed}
    <p class="note" role="alert" data-testid="load-error">
      {ui.t("app.load_failed")}
      <button type="button" data-testid="load-retry" onclick={() => switchTo(failed!)}
        >{ui.t("app.retry")}</button
      >
    </p>
  {/if}
  <LoadError />
  {@render children()}
</main>
