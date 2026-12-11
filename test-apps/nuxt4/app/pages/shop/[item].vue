<script setup lang="ts">
// Lot C1 fix S1: each item names its German slug (a plain value, kept-alive page).
const route = useRoute();
useLocaleParams({ de: { item: `${String(route.params.item)}-de` } });
</script>

<template><PageMark page="/shop/[item]" /></template>
