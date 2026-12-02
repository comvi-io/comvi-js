<script setup lang="ts">
// @ts-expect-error -- auto-imported only under experimental.inlineRouteRules (this layer's build)
defineRouteRules({ swr: 60 });
</script>

<template><p data-page="/inline-rules">inline rules</p></template>
