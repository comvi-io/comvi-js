<script setup lang="ts">
// A root catch-all OUTSIDE `comvi.pathnames`, beside translated routes (design note F.2 #24):
// the module lists it and the pages it overlaps. It shows the pages of a CMS under `/cms/`;
// any other path is the app's 404, as without it.
const route = useRoute();
const slug = [route.params.slug].flat();
if (slug[0] !== "cms")
  throw createError({ statusCode: 404, statusMessage: `Page not found: ${route.path}` });
</script>

<template><PageMark page="/[...slug]" /></template>
