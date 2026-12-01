<script setup lang="ts">
// The pathnames fixture (lot B-Nuxt): the page's `comvi.pathnames` key and its params, the
// values as vue-router hands them to a page (an empty catch-all tail left out: Nuxt 3 gives
// "" and Nuxt 4 nothing).
defineProps<{ page: string }>();
const route = useRoute();
const params = computed(() =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(route.params).filter(
        ([, v]) => v !== "" && !(Array.isArray(v) && v.length === 0),
      ),
    ),
  ),
);
</script>

<template>
  <div :data-page="page" data-testid="page-mark">{{ params }}</div>
</template>
