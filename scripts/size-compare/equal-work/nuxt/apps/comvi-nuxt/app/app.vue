<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <p>{{ t("items", { count: 2 }) }}</p>
</template>
