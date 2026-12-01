<script setup lang="ts">
// Route fields in definePageMeta: the module reads them (Nuxt scans page meta).
definePageMeta({ path: "/meta-page", alias: ["/meta-old"], name: "meta-page" });
</script>

<template><PageMark page="/meta-page" /></template>
