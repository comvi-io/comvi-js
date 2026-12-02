<script setup lang="ts">
// The client's cookie rule: a story without a German URL, its slug translated by the page.
const SLUGS: Record<string, string>[] = [{ en: "hello", uk: "pryvit" }];
const route = useRoute();
useLocaleParams(() => {
  const row = SLUGS.find((r) => Object.values(r).includes(String(route.params.slug)));
  return row ? Object.fromEntries(Object.entries(row).map(([l, slug]) => [l, { slug }])) : {};
});
</script>

<template>
  <div>
    <PageMark page="/story/[slug]" />
  </div>
</template>
