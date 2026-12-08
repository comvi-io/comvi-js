<script lang="ts">
  import { page } from "$app/state";
  import { useI18n } from "@comvi/svelte";
  import { fallbackLocale, localePath, locales } from "./locales";

  const ui = useI18n();
  // The path without its locale: "/uk/about" -> "/about".
  const path = $derived(
    page.params.locale
      ? page.url.pathname.slice(page.params.locale.length + 1) || "/"
      : page.url.pathname,
  );
</script>

<svelte:head>
  {#if page.status === 200}
    {#each locales as code (code)}
      <link rel="alternate" hreflang={code} href={page.url.origin + localePath(code, path)} />
    {/each}
    <link
      rel="alternate"
      hreflang="x-default"
      href={page.url.origin + localePath(fallbackLocale, path)}
    />
  {/if}
</svelte:head>

<nav class="switcher" aria-label={ui.t("app.language")}>
  {#each locales as code (code)}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- localePath() builds the path -->
    <a href={localePath(code, path) + page.url.search}
      hreflang={code}
      data-testid="locale-{code}"
      aria-current={code === ui.locale ? "page" : undefined}>{code}</a
    >
  {/each}
</nav>
