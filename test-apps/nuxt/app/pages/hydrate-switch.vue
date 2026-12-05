<script setup lang="ts">
// comvi-e2e: a `setLocale()` the page awaits while the app hydrates (`?to=<code>`): the page must
// hydrate and stay interactive, whichever locale it names. Called in the browser only, so the
// server renders the page as without it, and the page renders no translated text of its own.
const route = useRoute();
const { $i18n } = useNuxtApp();
if (import.meta.client && typeof route.query.to === "string") await $i18n.setLocale(route.query.to);
const clicks = ref(0);
</script>

<template>
  <button data-testid="hydrate-click" @click="clicks++">{{ clicks }}</button>
</template>
