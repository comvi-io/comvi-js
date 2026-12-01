<script setup lang="ts">
// Lot C1 fix S1: a persistent parent sets values (a plain value) for whatever member is on screen.
useLocaleParams({ de: { member: "mitglied" } });
</script>

<template>
  <div><NuxtPage /></div>
</template>
