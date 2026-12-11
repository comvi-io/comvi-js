<script setup lang="ts">
// useLocaleRoute in a real app: the route of /about in German, resolved by the module's table.
const localeRoute = useLocaleRoute();
const de = localeRoute("/about", "de");
</script>

<template>
  <p data-testid="locale-route">{{ de?.fullPath }}</p>
</template>
