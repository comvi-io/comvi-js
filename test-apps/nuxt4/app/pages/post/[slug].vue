<script setup lang="ts">
// Lot C1 fixture: translated parameter values (`useLocaleParams`). One post, its slug in each
// locale; the page names the others' so the switch, `<NuxtLinkLocale>` and hreflang use them.
const SLUGS: Record<string, string>[] = [
  { en: "hello", de: "hallo", uk: "pryvit" },
  { en: "world", de: "welt", uk: "svit" },
];
const route = useRoute();
// An await before the values (a fetch in a real page): concurrent renders interleave here.
await new Promise((resolve) => setTimeout(resolve, route.params.slug === "hello" ? 15 : 1));
useLocaleParams(() => {
  const row = SLUGS.find((r) => Object.values(r).includes(String(route.params.slug)));
  return row ? Object.fromEntries(Object.entries(row).map(([l, slug]) => [l, { slug }])) : {};
});
const switchLocalePath = useSwitchLocalePath();
</script>

<template>
  <div>
    <PageMark page="/post/[slug]" />
    <!-- After the page's values: the server HTML already names each locale's slug here. -->
    <NuxtLink data-testid="page-switch-de" :to="switchLocalePath('de')">de</NuxtLink>
    <NuxtLinkLocale
      data-testid="page-link-uk"
      :to="{ name: route.name!, params: route.params }"
      locale="uk"
      >uk</NuxtLinkLocale
    >
  </div>
</template>
