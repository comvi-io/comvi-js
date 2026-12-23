<script setup lang="ts">
// COMVI-12 fixture: `definePageMeta({ localeParams })`. The values are resolved before anything
// renders, so the switch of `app.vue` has the translated slug in the server HTML.
definePageMeta({
  localeParams: async (route) => {
    const { data } = await useEntry(String(route.params.slug));
    // After an `await`: a composable still works (as in `middleware` and `validate`).
    useNuxtApp();
    return data.value?.slugs;
  },
});
const { data: entry, refresh } = await useEntry(String(useRoute().params.slug));
</script>

<template>
  <div>
    <PageMark page="/entry/[slug]" />
    <p data-testid="entry-title">{{ entry?.title }}</p>
    <button data-testid="entry-refresh" @click="refresh()">refresh</button>
    <NuxtLink data-testid="entry-query" :to="{ query: { tab: 'b' } }">tab</NuxtLink>
  </div>
</template>
