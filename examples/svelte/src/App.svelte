<script lang="ts">
  import { setI18n, useI18n } from '@comvi/svelte';
  import LocaleSwitcher from './components/LocaleSwitcher.svelte';
  import { Router } from 'sv-router';
  import { i18n } from './i18n';
  import { route } from './router';

  // Makes the instance available to every component below.
  setI18n(i18n);

  // Read `locale` and `dir` through the object: they are getters over the live state.
  const r = useI18n();
  const t = r.t;

  $effect(() => {
    document.documentElement.lang = r.locale;
    document.documentElement.dir = r.dir;
  });

  // The start page is every path but the two inner pages (the router shows it for any other path).
  const isStart = $derived(route.pathname !== '/features' && route.pathname !== '/about');
</script>

<main>
    <header>
      <h1>{t('app.title')}</h1>
      <p class="intro">{t(isStart ? 'demo.start.intro' : 'demo.intro')}</p>
      <LocaleSwitcher />
    </header>

    <Router />

    {#if !isStart}
      <footer>
        <a href="https://comvi.io/docs/i18n">{t('demo.footer.docs')}</a>
        <a href="https://github.com/comvi-io/comvi-js/tree/main/examples/svelte"
          >{t('demo.footer.source')}</a
        >
        <span class="install">{t('demo.footer.install')} <code>npm i @comvi/svelte</code></span>
      </footer>
    {/if}
  </main>
